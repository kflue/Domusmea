import { DOCUMENT } from '@angular/common';
import { HttpErrorResponse, HttpResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import {
  BACKUP_PASSPHRASE_MAX_LENGTH,
  BACKUP_PASSPHRASE_MIN_LENGTH,
  BackupError,
  MAX_BACKUP_BYTES,
  RESTORE_CONFIRMATION,
} from '../../../shared/backup';
import { AuthApi } from '../../auth/auth-api';
import { BackupApi } from './backup-api';

@Component({
  selector: 'app-backup-settings',
  templateUrl: './backup-settings.html',
})
export class BackupSettings {
  private readonly api = inject(BackupApi);
  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);
  protected readonly auth = inject(AuthApi);

  protected readonly minPassphraseLength = BACKUP_PASSPHRASE_MIN_LENGTH;
  protected readonly maxPassphraseLength = BACKUP_PASSPHRASE_MAX_LENGTH;
  protected readonly maxBackupMb = MAX_BACKUP_BYTES / 1024 / 1024;
  protected readonly restoreConfirmation = RESTORE_CONFIRMATION;
  protected readonly downloadPassphrase = signal('');
  protected readonly restorePassphrase = signal('');
  protected readonly confirmation = signal('');
  protected readonly file = signal<File | undefined>(undefined);
  protected readonly busy = signal<'download' | 'export' | 'restore' | null>(null);
  protected readonly error = signal('');
  protected readonly status = signal('');

  protected selectFile(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    this.error.set('');
    this.status.set('');
    if (file && file.size > MAX_BACKUP_BYTES) {
      this.file.set(undefined);
      input.value = '';
      this.error.set(`The backup must not be larger than ${this.maxBackupMb} MB.`);
      return;
    }
    this.file.set(file);
  }

  protected async download(): Promise<void> {
    this.error.set('');
    this.status.set('');
    if (!validPassphrase(this.downloadPassphrase())) {
      this.error.set(passphraseMessage(this.minPassphraseLength, this.maxPassphraseLength));
      return;
    }
    this.busy.set('download');
    try {
      const response = await this.api.download({ passphrase: this.downloadPassphrase() });
      this.save(response, 'domusmea.dmbackup');
      this.downloadPassphrase.set('');
      this.status.set('The encrypted backup download has started.');
    } catch (error) {
      this.error.set(backupErrorText(error, 'The backup could not be created.'));
    } finally {
      this.busy.set(null);
    }
  }

  protected async exportData(): Promise<void> {
    this.error.set('');
    this.status.set('');
    this.busy.set('export');
    try {
      const response = await this.api.export();
      this.save(response, 'domusmea.json');
      this.status.set('The JSON export download has started.');
    } catch (error) {
      this.error.set(backupErrorText(error, 'The export could not be created.'));
    } finally {
      this.busy.set(null);
    }
  }

  protected async restore(): Promise<void> {
    this.error.set('');
    this.status.set('');
    const file = this.file();
    if (!file) {
      this.error.set('Choose a Domusmea backup file.');
      return;
    }
    if (!validPassphrase(this.restorePassphrase())) {
      this.error.set(passphraseMessage(this.minPassphraseLength, this.maxPassphraseLength));
      return;
    }
    if (this.confirmation() !== RESTORE_CONFIRMATION) {
      this.error.set(`Type ${RESTORE_CONFIRMATION} to confirm replacing all current data.`);
      return;
    }
    this.busy.set('restore');
    try {
      await this.api.restore({
        passphrase: this.restorePassphrase(),
        confirmation: RESTORE_CONFIRMATION,
        data: await readAsBase64(file),
      });
      this.auth.sessionEnded();
      await this.router.navigateByUrl('/login?restored=true');
    } catch (error) {
      this.error.set(backupErrorText(error, 'The backup could not be restored.'));
    } finally {
      this.busy.set(null);
    }
  }

  private save(response: HttpResponse<Blob>, fallback: string): void {
    if (!response.body) {
      throw new Error('The server returned an empty download.');
    }
    const disposition = response.headers.get('content-disposition') ?? '';
    const filename = /filename="([^"]+)"/.exec(disposition)?.[1] ?? fallback;
    const url = URL.createObjectURL(response.body);
    const anchor = this.document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    this.document.body.append(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}

function validPassphrase(value: string): boolean {
  return (
    value.length >= BACKUP_PASSPHRASE_MIN_LENGTH && value.length <= BACKUP_PASSPHRASE_MAX_LENGTH
  );
}

function passphraseMessage(min: number, max: number): string {
  return `Use a passphrase between ${min} and ${max} characters.`;
}

function backupErrorText(error: unknown, fallback: string): string {
  if (!(error instanceof HttpErrorResponse)) {
    return fallback;
  }
  const body = error.error as BackupError | null;
  if (body?.error === 'backup-too-large') {
    return `The backup must not be larger than ${MAX_BACKUP_BYTES / 1024 / 1024} MB.`;
  }
  if (body?.error === 'invalid-backup') {
    return body.message ?? 'The backup password is wrong or the file is invalid.';
  }
  if (body?.error === 'backup-busy') {
    return 'Another backup operation is already running. Please try again shortly.';
  }
  return fallback;
}

function readAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => {
      if (typeof reader.result !== 'string') {
        reject(new Error('The backup file could not be read.'));
        return;
      }
      resolve(reader.result.slice(reader.result.indexOf(',') + 1));
    };
    reader.readAsDataURL(file);
  });
}
