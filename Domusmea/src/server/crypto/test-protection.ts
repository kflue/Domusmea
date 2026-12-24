import { randomBytes } from 'node:crypto';
import { createDataProtection, DataProtection } from './data-protection';

const key = randomBytes(32);

export function testProtection(): DataProtection {
  return createDataProtection(key);
}
