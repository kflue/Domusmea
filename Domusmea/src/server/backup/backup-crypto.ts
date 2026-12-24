import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  scrypt as scryptCallback,
} from 'node:crypto';

const MAGIC = Buffer.from('DOMUSMEA', 'ascii');
const VERSION = Buffer.from([1]);
const CONTEXT = Buffer.concat([MAGIC, VERSION]);
const SALT_BYTES = 16;
const IV_BYTES = 12;
const TAG_BYTES = 16;
const KEY_BYTES = 32;
const HEADER_BYTES = MAGIC.length + VERSION.length + SALT_BYTES + IV_BYTES + TAG_BYTES;

export class InvalidBackupError extends Error {}

export async function encryptBackup(plaintext: Buffer, passphrase: string): Promise<Buffer> {
  const salt = randomBytes(SALT_BYTES);
  const iv = randomBytes(IV_BYTES);
  const key = await deriveKey(passphrase, salt);
  try {
    const cipher = createCipheriv('aes-256-gcm', key, iv, { authTagLength: TAG_BYTES });
    cipher.setAAD(CONTEXT);
    const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
    return Buffer.concat([MAGIC, VERSION, salt, iv, cipher.getAuthTag(), ciphertext]);
  } finally {
    key.fill(0);
  }
}

export async function decryptBackup(encrypted: Buffer, passphrase: string): Promise<Buffer> {
  if (
    encrypted.length <= HEADER_BYTES ||
    !encrypted.subarray(0, MAGIC.length).equals(MAGIC) ||
    !encrypted.subarray(MAGIC.length, MAGIC.length + VERSION.length).equals(VERSION)
  ) {
    throw new InvalidBackupError('This is not a supported Domusmea backup.');
  }
  const saltStart = MAGIC.length + VERSION.length;
  const ivStart = saltStart + SALT_BYTES;
  const tagStart = ivStart + IV_BYTES;
  const salt = encrypted.subarray(saltStart, ivStart);
  const iv = encrypted.subarray(ivStart, tagStart);
  const tag = encrypted.subarray(tagStart, HEADER_BYTES);
  const ciphertext = encrypted.subarray(HEADER_BYTES);
  const key = await deriveKey(passphrase, salt);
  try {
    const decipher = createDecipheriv('aes-256-gcm', key, iv, { authTagLength: TAG_BYTES });
    decipher.setAAD(CONTEXT);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  } catch (error) {
    throw new InvalidBackupError('The backup password is wrong or the file is damaged.', {
      cause: error,
    });
  } finally {
    key.fill(0);
  }
}

async function deriveKey(passphrase: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCallback(
      passphrase,
      salt,
      KEY_BYTES,
      { N: 16_384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 },
      (error, key) => (error ? reject(error) : resolve(key)),
    );
  });
}
