import { DOCUMENT } from '@angular/common';
import { HttpErrorResponse, HttpResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import {
  MAX_SHARED_DATA_BYTES,
  PortableData,
  RESTORE_CONFIRMATION,
  SharedDataError,
} from '../../../shared/shared-data';
import { AuthApi } from '../../auth/auth-api';
import { SharedDataApi } from './shared-data-api';

@Component({
  selector: 'app-shared-data-settings',
  templateUrl: './shared-data-settings.html',
})
export class SharedDataSettings {
  private readonly api = inject(SharedDataApi);
  private readonly document = inject(DOCUMENT);
  protected readonly auth = inject(AuthApi);

  protected readonly maxSharedDataMb = MAX_SHARED_DATA_BYTES / 1024 / 1024;
  protected readonly restoreConfirmation = RESTORE_CONFIRMATION;
  protected readonly confirmation = signal('');
  protected readonly file = signal<File | undefined>(undefined);
  protected readonly busy = signal<'export' | 'restore' | null>(null);
  protected readonly error = signal('');
  protected readonly status = signal('');

  protected selectFile(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    this.error.set('');
    this.status.set('');
    if (file && file.size > MAX_SHARED_DATA_BYTES) {
      this.file.set(undefined);
      input.value = '';
      this.error.set(`The shared-data file must not be larger than ${this.maxSharedDataMb} MB.`);
      return;
    }
    this.file.set(file);
  }

  protected async exportData(): Promise<void> {
    this.error.set('');
    this.status.set('');
    this.busy.set('export');
    try {
      const response = await this.api.export();
      this.save(response);
      this.status.set('The shared-data export download has started.');
    } catch (error) {
      this.error.set(errorText(error, 'The export could not be created.'));
    } finally {
      this.busy.set(null);
    }
  }

  protected async restore(): Promise<void> {
    this.error.set('');
    this.status.set('');
    const file = this.file();
    if (!file) {
      this.error.set('Choose a shared-data JSON file.');
      return;
    }
    if (this.confirmation() !== RESTORE_CONFIRMATION) {
      this.error.set(`Type ${RESTORE_CONFIRMATION} to confirm replacing the shared data.`);
      return;
    }
    this.busy.set('restore');
    try {
      await this.api.restore({
        confirmation: RESTORE_CONFIRMATION,
        data: await readJson(file),
      });
      this.confirmation.set('');
      this.file.set(undefined);
      this.status.set('Shared data restored. User accounts and settings were kept.');
    } catch (error) {
      this.error.set(errorText(error, 'The shared data could not be restored.'));
    } finally {
      this.busy.set(null);
    }
  }

  private save(response: HttpResponse<Blob>): void {
    if (!response.body) {
      throw new Error('The server returned an empty download.');
    }
    const disposition = response.headers.get('content-disposition') ?? '';
    const filename = /filename="([^"]+)"/.exec(disposition)?.[1] ?? 'domusmea.json';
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

function errorText(error: unknown, fallback: string): string {
  if (error instanceof SyntaxError) {
    return 'The selected file is not valid JSON.';
  }
  if (!(error instanceof HttpErrorResponse)) {
    return fallback;
  }
  const body = error.error as SharedDataError | null;
  if (body?.error === 'shared-data-too-large') {
    return `The shared-data file must not be larger than ${MAX_SHARED_DATA_BYTES / 1024 / 1024} MB.`;
  }
  if (body?.error === 'restore-busy') {
    return 'Another restore is already running. Please try again shortly.';
  }
  if (body?.error === 'invalid-shared-data') {
    return body.message ?? 'The shared-data file is invalid.';
  }
  return fallback;
}

function readJson(file: File): Promise<PortableData> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => {
      try {
        resolve(JSON.parse(String(reader.result)) as PortableData);
      } catch (error) {
        reject(error);
      }
    };
    reader.readAsText(file);
  });
}
