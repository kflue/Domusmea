import { randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { beforeEach, describe, expect, it } from 'vitest';
import { EmailSettingsInput } from '../../shared/email-settings';
import { openDatabase } from '../db';
import { EmailSettingsRepository } from './email-settings-repository';
import { createSecretBox } from './secret-box';

const smtp: EmailSettingsInput = {
  host: 'smtp.example.ch',
  port: 587,
  security: 'starttls',
  username: 'home@example.ch',
  password: 'secret',
  from: 'home@example.ch',
  recipients: ['anna@example.ch', 'ben@example.ch'],
};

describe('EmailSettingsRepository', () => {
  let db: DatabaseSync;
  let repository: EmailSettingsRepository;
  const now = () => '2026-10-14T08:00:00.000Z';

  beforeEach(() => {
    db = openDatabase(':memory:');
    repository = new EmailSettingsRepository(db, createSecretBox(randomBytes(32)), now);
  });

  const storedPassword = () =>
    (db.prepare('SELECT smtp_password FROM email_settings').get() as { smtp_password: string })
      .smtp_password;

  it('has defaults before anything was saved', () => {
    expect(repository.get()).toEqual({
      host: null,
      port: 587,
      security: 'starttls',
      username: null,
      passwordSet: false,
      from: null,
      recipients: [],
      canStorePassword: true,
    });
    expect(repository.mailConfig()).toEqual({ smtp: null, recipients: [] });
  });

  it('stores the password encrypted and never returns it from get()', () => {
    const saved = repository.save(smtp);

    expect(saved).toMatchObject({ host: 'smtp.example.ch', passwordSet: true });
    expect(JSON.stringify(saved)).not.toContain('secret');
    expect(storedPassword()).not.toContain('secret');
    expect(repository.mailConfig()).toEqual({
      smtp: {
        host: 'smtp.example.ch',
        port: 587,
        security: 'starttls',
        username: 'home@example.ch',
        password: 'secret',
        from: 'home@example.ch',
      },
      recipients: ['anna@example.ch', 'ben@example.ch'],
    });
  });

  it('keeps the password while the server stays the same, removes it on request', () => {
    repository.save(smtp);
    repository.save({ ...smtp, password: undefined, recipients: ['anna@example.ch'] });
    expect(repository.mailConfig().smtp?.password).toBe('secret');

    repository.save({ ...smtp, password: null });
    expect(repository.get().passwordSet).toBe(false);
  });

  it.each([
    ['host', { host: 'smtp.evil.example' }],
    ['port', { port: 2525 }],
    ['security', { security: 'none' as const }],
    ['username', { username: 'other' }],
  ])('removes a kept password when the %s changes', (_field, change) => {
    repository.save(smtp);
    repository.save({ ...smtp, ...change, password: undefined });
    expect(repository.get().passwordSet).toBe(false);
  });

  it('cannot decrypt a password whose server was changed in the database directly', () => {
    repository.save(smtp);
    db.exec(`UPDATE email_settings SET smtp_host = 'smtp.evil.example'`);
    expect(() => repository.mailConfig()).toThrow('cannot be decrypted');
  });

  it('encrypts every sensitive settings field in the raw database', () => {
    repository.save(smtp);
    const row = db.prepare('SELECT * FROM email_settings').get() as Record<string, unknown>;

    for (const field of [
      'smtp_host',
      'smtp_username',
      'smtp_password',
      'from_address',
      'recipients',
    ]) {
      expect(String(row[field])).toMatch(/^v1:/);
      expect(String(row[field])).not.toContain('smtp.example.ch');
      expect(String(row[field])).not.toContain('anna@example.ch');
    }
    expect(repository.get()).toMatchObject({
      host: 'smtp.example.ch',
      username: 'home@example.ch',
      from: 'home@example.ch',
      recipients: ['anna@example.ch', 'ben@example.ch'],
    });
  });

  it('encrypts existing plaintext settings during repository initialization', () => {
    db.prepare(
      `INSERT INTO email_settings (id, smtp_host, smtp_port, smtp_security, smtp_username,
         smtp_password, from_address, recipients, updated_at)
       VALUES (1, 'smtp.example.ch', 587, 'starttls', 'home@example.ch', NULL,
         'home@example.ch', '["anna@example.ch"]', '2026-01-01T00:00:00.000Z')`,
    ).run();

    const migrated = new EmailSettingsRepository(db, createSecretBox(randomBytes(32)), now);
    expect(migrated.get()).toMatchObject({
      host: 'smtp.example.ch',
      username: 'home@example.ch',
      recipients: ['anna@example.ch'],
    });
    const row = db.prepare('SELECT smtp_host, recipients FROM email_settings').get() as {
      smtp_host: string;
      recipients: string;
    };
    expect(row.smtp_host).toMatch(/^v1:/);
    expect(row.recipients).toMatch(/^v1:/);
  });

  it('cannot read sensitive settings with a different encryption key', () => {
    repository.save(smtp);
    expect(() => new EmailSettingsRepository(db, createSecretBox(randomBytes(32)), now)).toThrow();
  });
});
