import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes } from 'node:crypto';
import { createSecretBox, SecretBox } from '../email/secret-box';

export interface FieldProtection extends SecretBox {
  blindIndex(value: string): string;
}

export class DataProtection implements FieldProtection {
  private readonly box: SecretBox;
  private readonly indexKey: Buffer;
  private readonly key: Buffer;

  constructor(key: Buffer) {
    if (key.length !== 32) {
      throw new Error('The data-protection key must be 32 bytes.');
    }
    this.key = Buffer.from(key);
    this.indexKey = Buffer.from(
      hkdfSync('sha256', this.key, Buffer.alloc(0), 'domusmea-blind-index-v1', 32),
    );
    this.box = createSecretBox(this.key);
  }

  encrypt(plaintext: string, context: string): string {
    return this.box.encrypt(plaintext, context);
  }

  decrypt(sealed: string, context: string): string {
    return this.box.decrypt(sealed, context);
  }

  blindIndex(value: string): string {
    return createHmac('sha256', this.indexKey).update(value, 'utf8').digest('base64url');
  }

  encryptBytes(plaintext: Buffer, context: string): Buffer {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv, { authTagLength: 16 });
    cipher.setAAD(Buffer.from(context, 'utf8'));
    const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
    return Buffer.concat([Buffer.from([1]), iv, cipher.getAuthTag(), ciphertext]);
  }

  decryptBytes(sealed: Buffer, context: string): Buffer {
    if (sealed.length < 29 || sealed[0] !== 1) {
      throw new Error('Unknown encrypted binary format.');
    }
    const iv = sealed.subarray(1, 13);
    const tag = sealed.subarray(13, 29);
    const decipher = createDecipheriv('aes-256-gcm', this.key, iv, { authTagLength: 16 });
    decipher.setAAD(Buffer.from(context, 'utf8'));
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(sealed.subarray(29)), decipher.final()]);
  }
}

export function createDataProtection(key: Buffer): DataProtection {
  return new DataProtection(key);
}

export function dataProtectionFromEnv(value: string | undefined): DataProtection {
  if (!value) {
    throw new Error('SETTINGS_KEY is required to protect credentials and sensitive settings.');
  }
  const key = Buffer.from(value, 'base64');
  if (key.length !== 32) {
    throw new Error('SETTINGS_KEY must contain exactly 32 random bytes encoded as base64.');
  }
  return new DataProtection(key);
}
