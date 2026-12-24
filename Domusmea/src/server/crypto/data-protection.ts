import { createHmac, hkdfSync } from 'node:crypto';
import { createSecretBox, SecretBox } from '../email/secret-box';

export interface FieldProtection extends SecretBox {
  blindIndex(value: string): string;
}

export class DataProtection implements FieldProtection {
  private readonly box: SecretBox;
  private readonly indexKey: Buffer;

  constructor(key: Buffer) {
    if (key.length !== 32) {
      throw new Error('The data-protection key must be 32 bytes.');
    }
    this.indexKey = Buffer.from(
      hkdfSync('sha256', key, Buffer.alloc(0), 'domusmea-blind-index-v1', 32),
    );
    this.box = createSecretBox(key);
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
