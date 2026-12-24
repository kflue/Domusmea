import { describe, expect, it } from 'vitest';
import { decryptBackup, encryptBackup, InvalidBackupError } from './backup-crypto';

const PASSPHRASE = 'a long backup passphrase';

describe('backup crypto', () => {
  it('encrypts and decrypts binary data', async () => {
    const plaintext = Buffer.from([0, 1, 2, 3, 255, 0, 42]);
    const encrypted = await encryptBackup(plaintext, PASSPHRASE);

    expect(encrypted.equals(plaintext)).toBe(false);
    expect(encrypted.subarray(0, 8).toString('ascii')).toBe('DOMUSMEA');
    expect(await decryptBackup(encrypted, PASSPHRASE)).toEqual(plaintext);
  });

  it('rejects a wrong passphrase and tampering', async () => {
    const encrypted = await encryptBackup(Buffer.from('house data'), PASSPHRASE);

    await expect(decryptBackup(encrypted, 'another long passphrase')).rejects.toBeInstanceOf(
      InvalidBackupError,
    );
    encrypted[encrypted.length - 1] ^= 1;
    await expect(decryptBackup(encrypted, PASSPHRASE)).rejects.toBeInstanceOf(InvalidBackupError);
  });

  it('rejects unknown formats', async () => {
    await expect(decryptBackup(Buffer.from('not a backup'), PASSPHRASE)).rejects.toBeInstanceOf(
      InvalidBackupError,
    );
  });
});
