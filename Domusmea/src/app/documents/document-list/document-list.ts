import { DOCUMENT } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { afterNextRender, Component, computed, inject, Injector, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  DOCUMENT_MEDIA_TYPES,
  DocumentError,
  DocumentMediaType,
  DocumentSummary,
  MAX_DOCUMENT_BYTES,
} from '../../../shared/documents';
import { formatDate } from '../../../shared/format';
import { AuthApi } from '../../auth/auth-api';
import { ConfirmDelete } from '../../shared/confirm-delete';
import { DocumentsApi } from '../documents-api';

@Component({
  selector: 'app-document-list',
  imports: [RouterLink, ConfirmDelete],
  templateUrl: './document-list.html',
})
export class DocumentListPage {
  private readonly api = inject(DocumentsApi);
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  protected readonly auth = inject(AuthApi);

  protected readonly list = this.api.list;
  protected readonly documents = computed(() =>
    this.list.hasValue() ? this.list.value().documents : [],
  );
  protected readonly items = computed(() => (this.list.hasValue() ? this.list.value().items : []));
  protected readonly journal = computed(() =>
    this.list.hasValue() ? this.list.value().journal : [],
  );
  protected readonly search = signal('');
  protected readonly shown = computed(() => {
    const query = this.search().trim().toLowerCase();
    if (!query) {
      return this.documents();
    }
    return this.documents().filter((document) =>
      [document.name, document.itemName, document.journalTitle].some((value) =>
        value?.toLowerCase().includes(query),
      ),
    );
  });

  protected readonly file = signal<File | undefined>(undefined);
  protected readonly itemId = signal('');
  protected readonly journalEntryId = signal('');
  protected readonly uploading = signal(false);
  protected readonly downloading = signal<number | null>(null);
  protected readonly error = signal('');
  protected readonly status = signal('');
  protected readonly maxDocumentMb = MAX_DOCUMENT_BYTES / 1024 / 1024;
  protected readonly acceptedTypes = DOCUMENT_MEDIA_TYPES.join(',');
  protected readonly mediaLabels: Record<DocumentMediaType, string> = {
    'application/pdf': 'PDF',
    'image/png': 'PNG',
    'image/jpeg': 'JPEG',
    'image/webp': 'WebP',
  };
  protected readonly formatDate = formatDate;

  protected selectFile(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    this.error.set('');
    this.status.set('');
    if (file?.size === 0) {
      this.rejectFile(input, 'Choose a non-empty file.');
      return;
    }
    if (file && file.size > MAX_DOCUMENT_BYTES) {
      this.rejectFile(input, `The document must not be larger than ${this.maxDocumentMb} MB.`);
      return;
    }
    if (file && !DOCUMENT_MEDIA_TYPES.includes(file.type as DocumentMediaType)) {
      this.rejectFile(input, 'Choose a PDF, PNG, JPEG or WebP file.');
      return;
    }
    this.file.set(file);
  }

  protected async upload(event: Event): Promise<void> {
    event.preventDefault();
    const form = event.target as HTMLFormElement;
    const file = this.file();
    if (!file) {
      this.error.set('Choose a document to upload.');
      return;
    }
    this.error.set('');
    this.status.set('');
    this.uploading.set(true);
    try {
      const created = await this.api.upload(file, {
        itemId: this.itemId() ? Number(this.itemId()) : null,
        journalEntryId: this.journalEntryId() ? Number(this.journalEntryId()) : null,
      });
      this.status.set(`“${created.name}” was uploaded.`);
      this.file.set(undefined);
      this.itemId.set('');
      this.journalEntryId.set('');
      form.reset();
    } catch (error) {
      this.error.set(errorText(error, 'The document could not be uploaded. Please try again.'));
    } finally {
      this.uploading.set(false);
    }
  }

  protected async download(document: DocumentSummary): Promise<void> {
    this.error.set('');
    this.status.set('');
    this.downloading.set(document.id);
    try {
      const content = await this.api.download(document.id);
      this.save(content, document.name);
      this.status.set(`The download of “${document.name}” has started.`);
    } catch {
      this.error.set(`“${document.name}” could not be downloaded. Please try again.`);
    } finally {
      this.downloading.set(null);
    }
  }

  protected async delete(document: DocumentSummary): Promise<void> {
    this.error.set('');
    this.status.set('');
    try {
      await this.api.delete(document.id);
      this.status.set(`“${document.name}” was deleted.`);
      afterNextRender(() => this.document.getElementById('documents-heading')?.focus(), {
        injector: this.injector,
      });
    } catch {
      this.error.set(`“${document.name}” could not be deleted. Please try again.`);
    }
  }

  protected formatSize(bytes: number): string {
    if (bytes >= 1024 * 1024) {
      return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    }
    if (bytes >= 1024) {
      return `${Math.ceil(bytes / 1024)} KB`;
    }
    return `${bytes} B`;
  }

  private rejectFile(input: HTMLInputElement, message: string): void {
    this.file.set(undefined);
    input.value = '';
    this.error.set(message);
  }

  private save(content: Blob, name: string): void {
    const url = URL.createObjectURL(content);
    const anchor = this.document.createElement('a');
    anchor.href = url;
    anchor.download = name;
    this.document.body.append(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}

function errorText(error: unknown, fallback: string): string {
  if (!(error instanceof HttpErrorResponse)) {
    return fallback;
  }
  const body = error.error as DocumentError | null;
  if (body?.error === 'document-too-large' || error.status === 413) {
    return `The document must not be larger than ${MAX_DOCUMENT_BYTES / 1024 / 1024} MB.`;
  }
  if (body?.error === 'unsupported-media-type' || error.status === 415) {
    return 'Choose a PDF, PNG, JPEG or WebP file.';
  }
  if (error.status === 400) {
    return 'The document was rejected. Check the file and its links.';
  }
  return fallback;
}
