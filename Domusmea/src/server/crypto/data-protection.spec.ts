import { describe, expect, it } from 'vitest';
import { createDataProtection, dataProtectionFromEnv } from './data-protection';

describe('DataProtection', () => {
  it('encrypts fields and provides deterministic keyed lookup indices', () => {
    const protection = createDataProtection(Buffer.alloc(32, 7));
    const sealed = protection.encrypt('anna', 'users:test:username');

    expect(sealed).toMatch(/^v1:/);
    expect(sealed).not.toContain('anna');
    expect(protection.decrypt(sealed, 'users:test:username')).toBe('anna');
    expect(protection.blindIndex('anna')).toBe(protection.blindIndex('anna'));
    expect(protection.blindIndex('anna')).not.toBe(protection.blindIndex('ben'));
    expect(protection.blindIndex('anna')).not.toContain('anna');
  });

  it('authenticates the field context and requires the same key', () => {
    const protection = createDataProtection(Buffer.alloc(32, 7));
    const sealed = protection.encrypt('secret', 'users:test:password');

    expect(() => protection.decrypt(sealed, 'users:other:password')).toThrow();
    expect(() =>
      createDataProtection(Buffer.alloc(32, 8)).decrypt(sealed, 'users:test:password'),
    ).toThrow();
  });

  it('encrypts binary content with an authenticated row context', () => {
    const protection = createDataProtection(Buffer.alloc(32, 7));
    const content = Buffer.from([0, 1, 2, 255, 10]);
    const sealed = protection.encryptBytes(content, 'documents:1:content');

    expect(sealed).not.toEqual(content);
    expect(sealed.includes(content)).toBe(false);
    expect(protection.decryptBytes(sealed, 'documents:1:content')).toEqual(content);
    expect(() => protection.decryptBytes(sealed, 'documents:2:content')).toThrow();
    const tampered = Buffer.from(sealed);
    tampered[tampered.length - 1] ^= 1;
    expect(() => protection.decryptBytes(tampered, 'documents:1:content')).toThrow();
  });

  it('requires a valid SETTINGS_KEY', () => {
    expect(() => dataProtectionFromEnv(undefined)).toThrow('SETTINGS_KEY is required');
    expect(() => dataProtectionFromEnv('c2hvcnQ=')).toThrow('exactly 32 random bytes');
    expect(() => dataProtectionFromEnv(Buffer.alloc(32, 7).toString('base64'))).not.toThrow();
  });
});
