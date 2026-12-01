import raw from '../../../midnight.config.json';

export interface NetworkConfig {
  networkId: string;
  indexer: string;
  indexerWS: string;
  nodeRpc: string;
  /**
   * Before a party accepts the terms or deposits, the pre-flight confirms with the node (`nodeRpc`) that the contract is
   * immutable, as the indexer reports. "required" (default): blocked when the node cannot be read; "warn": a warning
   * only; "off": no cross-check.
   */
  authorityCrossCheck?: 'required' | 'warn' | 'off';
  proofServer: string;
  faucet: string;
  explorer: string;
}

/** Contract build settings (`contract` block of midnight.config.json). */
export interface ContractConfig {
  source: string;
  name: string;
  managedDir: string;
  sdkDir: string;
  testsDir: string;
  /** compactc toolchain; must emit the runtime midnight-js expects (0.36.x ↔ runtime 0.21.0 ↔ ledger 9, midnight-js 5). */
  compilerVersion: string;
  /**
   * Circuits whose verifier keys go into the deploy transaction itself. The rest are registered in follow-up
   * maintenance transactions (staged deploy): a deploy carrying every key risks "exhaust the block limits".
   */
  deployCircuits: string[];
  /** Circuits registered per maintenance transaction after the deploy (default 4). */
  maintenanceBatchSize?: number;
  /** Version id of the current contract (new escrows are deployed with it), e.g. "v3". */
  version: string;
  /**
   * Earlier contract versions the dApp still supports (CLAUDE.md "Backward compatibility after a contract upgrade"):
   * each keeps its frozen source and compiler output; the /zk route serves its keys under `/zk/<name>`.
   */
  previousVersions?: PreviousContractVersion[];
}

export interface PreviousContractVersion {
  version: string;
  name: string;
  source: string;
  managedDir: string;
}

export const networkConfig: NetworkConfig = raw as NetworkConfig;
export const contractConfig: ContractConfig = (raw as { contract: ContractConfig }).contract;

/** Verifier keys per maintenance transaction (staged deploy, phase 2). Clamped to 1..10. */
export const MAINTENANCE_BATCH_SIZE = Math.min(10, Math.max(1, Math.floor(contractConfig.maintenanceBatchSize ?? 4)));

export const explorerTxUrl = (hash: string) => `${networkConfig.explorer}/tx/${hash}`;
export const explorerContractUrl = (addr: string) => `${networkConfig.explorer}/contract/${addr}`;

/**
 * HTTP GraphQL endpoint of the configured indexer as the browser should call it: the same-origin `/api/indexer` proxy
 * (see src/app/api/indexer/route.ts), so indexer error responses are never misreported as CORS failures. On the
 * server and in tests, the indexer itself. WebSocket subscriptions keep using `networkConfig.indexerWS` directly.
 */
/**
 * JSON-RPC endpoint of the configured node as the browser should call it: the same-origin `/api/node` proxy (see
 * src/app/api/node/route.ts), which forwards only `midnight_contractState`. On the server and in tests, the node itself.
 */
/** The only node JSON-RPC method the dApp calls (and the `/api/node` proxy forwards). */
export const NODE_STATE_METHOD = 'midnight_contractState';

export const nodeRpcHttpUrl = (): string => (typeof window !== 'undefined' ? `${window.location.origin}/api/node` : networkConfig.nodeRpc);

export const indexerHttpUrl = (): string => (typeof window !== 'undefined' ? `${window.location.origin}/api/indexer` : networkConfig.indexer);
