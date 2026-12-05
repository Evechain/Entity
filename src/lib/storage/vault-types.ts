export interface JsonVault {
  load<T>(fallback: T): Promise<T>;
  save<T>(value: T): Promise<void>;
}

export interface EncryptedVaultEnvelope {
  version: 1;
  kdf: "pbkdf2-sha256";
  iterations: number;
  cipher: "aes-256-gcm";
  salt: string;
  nonce: string;
  ciphertext: string;
}
