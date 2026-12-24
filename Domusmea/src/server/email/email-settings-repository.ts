import { DatabaseSync } from 'node:sqlite';
import {
  DEFAULT_SMTP_PORT,
  EmailSettings,
  EmailSettingsInput,
  SmtpSecurity,
} from '../../shared/email-settings';
import { SmtpConfig } from './mailer';
import { SecretBox } from './secret-box';

interface EmailSettingsRow {
  smtp_host: string | null;
  smtp_port: number;
  smtp_security: SmtpSecurity;
  smtp_username: string | null;
  smtp_password: string | null;
  from_address: string | null;
  recipients: string;
}

export interface MailConfig {
  smtp: SmtpConfig | null;
  recipients: string[];
}

export class PasswordUnreadableError extends Error {}

export class EmailSettingsRepository {
  constructor(
    private readonly db: DatabaseSync,
    private readonly protection: SecretBox,
    private readonly now: () => string,
  ) {
    this.migrateSensitiveData();
  }

  get canStorePassword(): boolean {
    return true;
  }

  get(): EmailSettings {
    const row = this.decodedRow();
    return {
      host: row?.smtp_host ?? null,
      port: row?.smtp_port ?? DEFAULT_SMTP_PORT,
      security: row?.smtp_security ?? 'starttls',
      username: row?.smtp_username ?? null,
      passwordSet: (row?.smtp_password ?? null) !== null,
      from: row?.from_address ?? null,
      recipients: recipientsOf(row),
      canStorePassword: true,
    };
  }

  save(input: EmailSettingsInput): EmailSettings {
    const old = this.decodedRow();
    let password: string | null;
    if (input.password === undefined) {
      const sameServer =
        old !== undefined &&
        old.smtp_host === input.host &&
        old.smtp_port === input.port &&
        old.smtp_security === input.security &&
        old.smtp_username === input.username;
      password = sameServer ? old.smtp_password : null;
    } else if (input.password === null) {
      password = null;
    } else {
      password = this.protection.encrypt(input.password, serverContext(input));
    }
    this.db
      .prepare(
        `INSERT INTO email_settings (id, smtp_host, smtp_port, smtp_security, smtp_username,
           smtp_password, from_address, recipients, updated_at)
         VALUES (1, :host, :port, :security, :username, :password, :from, :recipients, :now)
         ON CONFLICT (id) DO UPDATE SET
           smtp_host = excluded.smtp_host, smtp_port = excluded.smtp_port,
           smtp_security = excluded.smtp_security, smtp_username = excluded.smtp_username,
           smtp_password = excluded.smtp_password, from_address = excluded.from_address,
           recipients = excluded.recipients, updated_at = excluded.updated_at`,
      )
      .run({
        host: this.encode(input.host, 'smtp_host'),
        port: input.port,
        security: input.security,
        username: this.encode(input.username, 'smtp_username'),
        password,
        from: this.encode(input.from, 'from_address'),
        recipients: this.encode(JSON.stringify(input.recipients), 'recipients') as string,
        now: this.now(),
      });
    return this.get();
  }

  mailConfig(): MailConfig {
    const row = this.decodedRow();
    const recipients = recipientsOf(row);
    if (!row?.smtp_host) {
      return { smtp: null, recipients };
    }
    return {
      smtp: {
        host: row.smtp_host,
        port: row.smtp_port,
        security: row.smtp_security,
        username: row.smtp_username,
        password: row.smtp_password === null ? null : this.decryptPassword(row.smtp_password, row),
        from: row.from_address ?? '',
      },
      recipients,
    };
  }

  private migrateSensitiveData(): void {
    const row = this.row();
    if (!row) {
      return;
    }
    const decoded = this.decodeRow(row);
    const password =
      row.smtp_password === null || isEncrypted(row.smtp_password)
        ? row.smtp_password
        : this.protection.encrypt(row.smtp_password, serverContext(decoded));
    this.db
      .prepare(
        `UPDATE email_settings SET smtp_host = ?, smtp_username = ?, smtp_password = ?,
           from_address = ?, recipients = ? WHERE id = 1`,
      )
      .run(
        this.encode(decoded.smtp_host, 'smtp_host'),
        this.encode(decoded.smtp_username, 'smtp_username'),
        password,
        this.encode(decoded.from_address, 'from_address'),
        this.encode(decoded.recipients, 'recipients'),
      );
  }

  private row(): EmailSettingsRow | undefined {
    return this.db
      .prepare(
        `SELECT smtp_host, smtp_port, smtp_security, smtp_username, smtp_password, from_address,
           recipients FROM email_settings WHERE id = 1`,
      )
      .get() as EmailSettingsRow | undefined;
  }

  private decodedRow(): EmailSettingsRow | undefined {
    const row = this.row();
    return row && this.decodeRow(row);
  }

  private decodeRow(row: EmailSettingsRow): EmailSettingsRow {
    return {
      ...row,
      smtp_host: this.decode(row.smtp_host, 'smtp_host'),
      smtp_username: this.decode(row.smtp_username, 'smtp_username'),
      from_address: this.decode(row.from_address, 'from_address'),
      recipients: this.decode(row.recipients, 'recipients') as string,
    };
  }

  private decode(value: string | null, field: string): string | null {
    return value !== null && isEncrypted(value)
      ? this.protection.decrypt(value, `email_settings:${field}`)
      : value;
  }

  private encode(value: string | null, field: string): string | null {
    return value !== null && !isEncrypted(value)
      ? this.protection.encrypt(value, `email_settings:${field}`)
      : value;
  }

  private decryptPassword(sealed: string, row: EmailSettingsRow): string {
    try {
      return this.protection.decrypt(sealed, serverContext(row));
    } catch (error) {
      throw new PasswordUnreadableError(
        'The stored SMTP password cannot be decrypted. Check SETTINGS_KEY or enter the password again.',
        { cause: error },
      );
    }
  }
}

function serverContext(server: EmailSettingsInput | EmailSettingsRow): string {
  const host = 'host' in server ? server.host : server.smtp_host;
  const port = 'port' in server ? server.port : server.smtp_port;
  const security = 'security' in server ? server.security : server.smtp_security;
  const username = 'username' in server ? server.username : server.smtp_username;
  return JSON.stringify([host ?? null, port, security, username ?? null]);
}

function recipientsOf(row: EmailSettingsRow | undefined): string[] {
  return row ? (JSON.parse(row.recipients) as string[]) : [];
}

function isEncrypted(value: string): boolean {
  return value.startsWith('v1:');
}
