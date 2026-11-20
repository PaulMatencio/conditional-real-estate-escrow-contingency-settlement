import { describe, expect, it } from 'vitest';
import { buildTablePdf, wrapText } from '@/application/txLogPdf';

const latin = (b: Uint8Array) => Array.from(b, (c) => String.fromCharCode(c)).join('');
const table = (rows: number) => ({
  title: 'Transaction log',
  subtitle: ['preview · all escrows'],
  headers: ['When', 'Action', 'Tx'],
  widths: [90, 200, 300],
  rows: Array.from({ length: rows }, (_, i) => ({ cells: [`2026-11-20 10:00:${String(i % 60).padStart(2, '0')}`, `action(${i}) \\ x`, 'a'.repeat(64)], note: i === 0 ? 'failed: café — é' : undefined }))
});

describe('transaction log PDF', () => {
  it('is a well-formed PDF with an accurate xref table', () => {
    const s = latin(buildTablePdf(table(3)));
    expect(s.startsWith('%PDF-1.4')).toBe(true);
    expect(s.trimEnd().endsWith('%%EOF')).toBe(true);
    const start = Number(/startxref\n(\d+)/.exec(s)![1]);
    expect(s.slice(start, start + 4)).toBe('xref');
    const entries = [...s.slice(start).matchAll(/^(\d{10}) 00000 n $/gm)].map((m) => Number(m[1]));
    entries.forEach((off, i) => expect(s.slice(off, off + `${i + 1} 0 obj`.length)).toBe(`${i + 1} 0 obj`));
  });

  it('escapes parentheses and backslashes, and keeps Latin-1 text', () => {
    const s = latin(buildTablePdf(table(1)));
    expect(s).toContain('action\\(0\\) \\\\ x');
    expect(s).toContain('caf\xe9');
  });

  it('breaks long tables over several pages, each numbered', () => {
    const s = latin(buildTablePdf(table(200)));
    const pages = Number(/\/Count (\d+)/.exec(s)![1]);
    expect(pages).toBeGreaterThan(2);
    expect(s).toContain(`Page ${pages} / ${pages}`);
  });

  it('wraps a hash inside its column', () => {
    expect(wrapText('a'.repeat(64), 100, 7).every((l) => l.length <= Math.floor(100 / (0.56 * 7)))).toBe(true);
  });
});
