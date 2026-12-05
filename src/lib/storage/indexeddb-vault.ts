import type { EncryptedVaultEnvelope, JsonVault } from "./vault-types";
export type { EncryptedVaultEnvelope, JsonVault } from "./vault-types";

const DB_NAME = "evechain-entity-studio-vault";
const STORE_NAME = "vaults";
const RECORD_KEY = "primary";
const AAD = new TextEncoder().encode("evechain-device-vault:v1");
const PBKDF2_ITERATIONS = 310_000;

export class VaultLockedError extends Error {
  constructor(message = "Encrypted vault is locked. Unlock it before reading or modifying protected data.") {
    super(message);
    this.name = "VaultLockedError";
  }
}

export class VaultDecryptionError extends Error {
  constructor(message = "Incorrect vault passphrase or corrupted encrypted vault data.") {
    super(message);
    this.name = "VaultDecryptionError";
  }
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary);
}

function fromBase64(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function openVaultDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB is not available in this environment"));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Failed to open IndexedDB vault"));
  });
}

async function readEnvelope(key = RECORD_KEY): Promise<EncryptedVaultEnvelope | null> {
  const db = await openVaultDb();
  try {
    return await new Promise<EncryptedVaultEnvelope | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => resolve((req.result as EncryptedVaultEnvelope | undefined) ?? null);
      req.onerror = () => reject(req.error ?? new Error("Failed to read encrypted vault"));
    });
  } finally {
    db.close();
  }
}

async function writeEnvelope(envelope: EncryptedVaultEnvelope, key = RECORD_KEY): Promise<void> {
  const db = await openVaultDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const req = tx.objectStore(STORE_NAME).put(envelope, key);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error ?? new Error("Failed to write encrypted vault"));
    });
  } finally {
    db.close();
  }
}

async function deleteEnvelope(key = RECORD_KEY): Promise<void> {
  const db = await openVaultDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const req = tx.objectStore(STORE_NAME).delete(key);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error ?? new Error("Failed to delete encrypted vault"));
    });
  } finally {
    db.close();
  }
}

async function deriveAesKey(passphrase: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  if (!globalThis.crypto?.subtle) {
    throw new Error("Web Crypto API (crypto.subtle) is required for encrypted browser storage");
  }
  const baseKey = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: salt as BufferSource, iterations, hash: "SHA-256" },
    baseKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

/**
 * Browser-safe encrypted IndexedDB vault implementing JsonVault.
 * Protects keys and private Agent journals with PBKDF2-SHA256 + AES-256-GCM.
 * Never overwrites an existing encrypted vault if locked or key-mismatched.
 */
export class EncryptedIndexedDbVault implements JsonVault {
  private passphrase: string | null = null;
  private writeQueue: Promise<void> = Promise.resolve();

  constructor(private readonly recordKey = RECORD_KEY) {}

  get isUnlocked(): boolean {
    return this.passphrase !== null;
  }

  lock(): void {
    this.passphrase = null;
  }

  async exists(): Promise<boolean> {
    const env = await readEnvelope(this.recordKey);
    return env !== null;
  }

  async initialize(passphrase: string): Promise<void> {
    if (passphrase.length < 12) {
      throw new Error("Vault passphrase must be at least 12 characters");
    }
    const existing = await readEnvelope(this.recordKey);
    if (existing !== null) {
      throw new Error("An encrypted vault already exists. Unlock it instead of overwriting it.");
    }
    this.passphrase = passphrase;
    await this.save({});
  }

  async unlock(passphrase: string): Promise<Record<string, unknown>> {
    if (passphrase.length < 12) {
      throw new Error("Vault passphrase must be at least 12 characters");
    }
    const envelope = await readEnvelope(this.recordKey);
    if (!envelope) {
      throw new Error("No encrypted vault exists yet. Initialize a new vault first.");
    }
    this.passphrase = passphrase;
    try {
      return await this.load<Record<string, unknown>>({});
    } catch (error) {
      this.passphrase = null;
      throw error;
    }
  }

  async exportEncryptedEnvelope(): Promise<EncryptedVaultEnvelope> {
    const envelope = await readEnvelope(this.recordKey);
    if (!envelope) throw new Error("No encrypted vault exists to export");
    return envelope;
  }

  async importEncryptedEnvelope(envelope: EncryptedVaultEnvelope, passphrase: string): Promise<void> {
    if (
      envelope.version !== 1 ||
      envelope.kdf !== "pbkdf2-sha256" ||
      envelope.cipher !== "aes-256-gcm" ||
      !envelope.salt ||
      !envelope.nonce ||
      !envelope.ciphertext
    ) {
      throw new Error("Unsupported or malformed vault backup envelope");
    }
    // Verify decryption before writing into IndexedDB.
    await this.decryptEnvelope(envelope, passphrase);
    await writeEnvelope(envelope, this.recordKey);
    this.passphrase = passphrase;
  }

  async eraseVaultCompletely(): Promise<void> {
    this.passphrase = null;
    await deleteEnvelope(this.recordKey);
  }

  private async decryptEnvelope<T>(envelope: EncryptedVaultEnvelope, passphrase: string): Promise<T> {
    if (
      envelope.version !== 1 ||
      envelope.kdf !== "pbkdf2-sha256" ||
      envelope.cipher !== "aes-256-gcm"
    ) {
      throw new Error("Unsupported or malformed encrypted vault envelope");
    }
    const salt = fromBase64(envelope.salt);
    const nonce = fromBase64(envelope.nonce);
    const ciphertext = fromBase64(envelope.ciphertext);
    if (salt.length !== 16 || nonce.length !== 12 || ciphertext.length < 16) {
      throw new Error("Encrypted vault envelope has invalid cryptographic parameters");
    }
    const key = await deriveAesKey(passphrase, salt, envelope.iterations || PBKDF2_ITERATIONS);
    try {
      const clear = await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: nonce as BufferSource, additionalData: AAD },
        key,
        ciphertext as BufferSource,
      );
      return JSON.parse(new TextDecoder().decode(clear)) as T;
    } catch {
      throw new VaultDecryptionError();
    }
  }

  async load<T>(fallback: T): Promise<T> {
    const envelope = await readEnvelope(this.recordKey);
    if (!envelope) {
      return fallback;
    }
    if (!this.passphrase) {
      throw new VaultLockedError();
    }
    return this.decryptEnvelope<T>(envelope, this.passphrase);
  }

  async save<T>(value: T): Promise<void> {
    const task = this.writeQueue.then(async () => {
      if (!this.passphrase) {
        const existing = await readEnvelope(this.recordKey);
        if (existing) {
          throw new VaultLockedError("Cannot save: an encrypted vault already exists and is currently locked.");
        }
        throw new VaultLockedError("Unlock or initialize the encrypted vault before saving.");
      }
      const salt = crypto.getRandomValues(new Uint8Array(16));
      const nonce = crypto.getRandomValues(new Uint8Array(12));
      const key = await deriveAesKey(this.passphrase, salt, PBKDF2_ITERATIONS);
      const clear = new TextEncoder().encode(JSON.stringify(value));
      const encrypted = new Uint8Array(
        await crypto.subtle.encrypt(
          { name: "AES-GCM", iv: nonce as BufferSource, additionalData: AAD },
          key,
          clear as BufferSource,
        ),
      );
      const envelope: EncryptedVaultEnvelope = {
        version: 1,
        kdf: "pbkdf2-sha256",
        iterations: PBKDF2_ITERATIONS,
        cipher: "aes-256-gcm",
        salt: toBase64(salt),
        nonce: toBase64(nonce),
        ciphertext: toBase64(encrypted),
      };
      await writeEnvelope(envelope, this.recordKey);
    });
    this.writeQueue = task.then(() => undefined, () => undefined);
    return task;
  }
}

/** Deterministic in-memory vault strictly for automated unit tests. */
export class MemoryJsonVault implements JsonVault {
  private data: unknown = undefined;

  async load<T>(fallback: T): Promise<T> {
    return this.data === undefined ? fallback : (structuredClone(this.data) as T);
  }

  async save<T>(value: T): Promise<void> {
    this.data = structuredClone(value);
  }
}
