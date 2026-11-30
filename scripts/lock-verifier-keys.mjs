#!/usr/bin/env node
/**
 * Verifier-key lock (CLAUDE.md "Backward compatibility after a contract upgrade").
 *
 * An escrow only opens if the dApp's build of its contract version has byte-identical verifier keys to the ones
 * registered on-chain. Compilation is deterministic, so keys only change when a version's SOURCE (or the compiler)
 * changes: that is exactly what breaks every escrow already deployed with that version (as happened to v1 escrows,
 * and to v2 escrows deployed before the cooling-off change). This lock records SHA-256 of every verifier key of every
 * supported version, keyed by version id (not directory), and tests/verifierKeysLock.test.ts fails on any drift.
 *
 *   node scripts/lock-verifier-keys.mjs           add versions missing from the lock (never rewrites an entry)
 *   node scripts/lock-verifier-keys.mjs --check   exit 1 if a locked key differs or a supported version is unlocked
 *   node scripts/lock-verifier-keys.mjs --force v5   rewrite one version's entry (ONLY before any escrow of it exists)
 *
 * Freezing the current version into contract/versions/v<N> and managed/escrow-v<N> keeps its keys (same source, same
 * compiler), so its lock entry stays valid when it moves directory.
 */
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const LOCK_PATH = join(root, 'contract', 'verifier-keys.lock.json');

/** Every supported version: id → managed directory (current first). */
export function supportedVersions() {
  const cfg = JSON.parse(readFileSync(join(root, 'midnight.config.json'), 'utf8')).contract;
  return [
    { id: cfg.version, dir: cfg.managedDir },
    ...(cfg.previousVersions ?? []).map((p) => ({ id: p.version, dir: p.managedDir }))
  ];
}

/** SHA-256 of each `<circuit>.verifier` of a managed build, sorted by circuit. */
export function hashKeys(dir) {
  const keys = join(root, dir, 'keys');
  if (!existsSync(keys)) throw new Error(`${dir}/keys not found: run the full ZK build of this version first`);
  const out = {};
  for (const f of readdirSync(keys).filter((n) => n.endsWith('.verifier')).sort()) {
    out[f.replace(/\.verifier$/, '')] = createHash('sha256').update(readFileSync(join(keys, f))).digest('hex');
  }
  return out;
}

export const readLock = () => (existsSync(LOCK_PATH) ? JSON.parse(readFileSync(LOCK_PATH, 'utf8')) : {});

/** Differences between the lock and the builds: [] when everything matches. */
export function drift(lock = readLock()) {
  const problems = [];
  for (const { id, dir } of supportedVersions()) {
    const locked = lock[id];
    if (!locked) {
      problems.push(`${id}: not in the lock (run npm run keys:lock)`);
      continue;
    }
    const built = hashKeys(dir);
    for (const c of new Set([...Object.keys(locked), ...Object.keys(built)])) {
      if (!(c in built)) problems.push(`${id}.${c}: locked but missing from ${dir}/keys`);
      else if (!(c in locked)) problems.push(`${id}.${c}: built but not locked`);
      else if (locked[c] !== built[c]) problems.push(`${id}.${c}: verifier key changed (escrows deployed with ${id} would no longer open)`);
    }
  }
  return problems;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args[0] === '--check') {
    const p = drift();
    if (p.length) {
      console.error(`Verifier-key lock: ${p.length} problem(s)\n  ${p.join('\n  ')}`);
      process.exit(1);
    }
    console.log('Verifier-key lock: every supported version matches.');
  } else {
    const force = args[0] === '--force' ? args[1] : null;
    const lock = readLock();
    for (const { id, dir } of supportedVersions()) {
      if (lock[id] && id !== force) continue;
      lock[id] = hashKeys(dir);
      console.log(`locked ${id} (${dir}): ${Object.keys(lock[id]).length} circuits`);
    }
    writeFileSync(LOCK_PATH, JSON.stringify(lock, null, 2) + '\n');
  }
}
