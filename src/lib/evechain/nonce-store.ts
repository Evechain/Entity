import type { NonceProvider } from "@evechain/bots-sdk";

export interface NonceStoreBackend {
  getNextNonce(key: string): Promise<number | null>;
  setNextNonce(key: string, nextNonce: number): Promise<void>;
}

/**
 * Concurrency-safe, durable nonce allocator scoped by (networkId, actorPublicKey).
 * Serializes concurrent reservations per actor key so parallel transactions
 * never reuse or collide on the same nonce.
 */
export class DurableNonceProvider implements NonceProvider {
  private readonly queues = new Map<string, Promise<number>>();
  private readonly memoryFallback = new Map<string, number>();

  constructor(private readonly backend?: NonceStoreBackend) {}

  async reserve(networkId: string, actorPublicKey: string, minimumNextNonce = 1): Promise<number> {
    if (!Number.isSafeInteger(minimumNextNonce) || minimumNextNonce < 1) {
      throw new RangeError("minimum nonce must be a positive safe integer");
    }
    const normalizedNetwork = networkId.trim();
    const normalizedActor = actorPublicKey.trim().toLowerCase();
    if (!normalizedNetwork || !/^[0-9a-f]{64}$/.test(normalizedActor)) {
      throw new Error("Nonce reservation requires a valid network ID and 32-byte Ed25519 public key");
    }

    const key = `${normalizedNetwork}:${normalizedActor}`;
    const prev = this.queues.get(key) ?? Promise.resolve(0);

    const nextPromise = prev.then(
      async () => {
        const persisted = this.backend ? await this.backend.getNextNonce(key) : null;
        const currentMem = this.memoryFallback.get(key) ?? 1;
        const base = Math.max(minimumNextNonce, persisted ?? 1, currentMem);
        if (base >= Number.MAX_SAFE_INTEGER) {
          throw new Error("Nonce space exhausted");
        }
        const nextValue = base + 1;
        this.memoryFallback.set(key, nextValue);
        if (this.backend) {
          await this.backend.setNextNonce(key, nextValue);
        }
        return base;
      },
      async () => {
        const persisted = this.backend ? await this.backend.getNextNonce(key) : null;
        const currentMem = this.memoryFallback.get(key) ?? 1;
        const base = Math.max(minimumNextNonce, persisted ?? 1, currentMem);
        if (base >= Number.MAX_SAFE_INTEGER) {
          throw new Error("Nonce space exhausted");
        }
        const nextValue = base + 1;
        this.memoryFallback.set(key, nextValue);
        if (this.backend) {
          await this.backend.setNextNonce(key, nextValue);
        }
        return base;
      },
    );

    this.queues.set(key, nextPromise);
    return nextPromise;
  }
}

export class IndexedDbNonceBackend implements NonceStoreBackend {
  private readonly dbName = "evechain-entity-studio-nonces";
  private readonly storeName = "nonces";

  private openDb(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      if (typeof indexedDB === "undefined") {
        reject(new Error("IndexedDB is unavailable in this environment"));
        return;
      }
      const req = indexedDB.open(this.dbName, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(this.storeName)) {
          db.createObjectStore(this.storeName);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error("Failed to open nonce database"));
    });
  }

  async getNextNonce(key: string): Promise<number | null> {
    const db = await this.openDb();
    try {
      return await new Promise<number | null>((resolve, reject) => {
        const tx = db.transaction(this.storeName, "readonly");
        const req = tx.objectStore(this.storeName).get(key);
        req.onsuccess = () => {
          const val = req.result;
          resolve(typeof val === "number" && Number.isSafeInteger(val) && val >= 1 ? val : null);
        };
        req.onerror = () => reject(req.error ?? new Error("Failed to read nonce"));
      });
    } finally {
      db.close();
    }
  }

  async setNextNonce(key: string, nextNonce: number): Promise<void> {
    const db = await this.openDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(this.storeName, "readwrite");
        const req = tx.objectStore(this.storeName).put(nextNonce, key);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error ?? new Error("Failed to persist nonce"));
      });
    } finally {
      db.close();
    }
  }
}
