export declare const LOCK_PATH: string;
export declare function supportedVersions(): { id: string; dir: string }[];
export declare function hashKeys(dir: string): Record<string, string>;
export declare function readLock(): Record<string, Record<string, string>>;
export declare function drift(lock?: Record<string, Record<string, string>>): string[];
