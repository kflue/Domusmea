import { HttpClient, HttpHeaders, HttpParams, httpResource } from '@angular/common/http';
import { inject, Service } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { DocumentLinkInput, DocumentList, DocumentSummary } from '../../shared/documents';

export const DOCUMENTS_URL = '/api/documents';

@Service()
export class DocumentsApi {
  private readonly http = inject(HttpClient);

  readonly list = httpResource<DocumentList>(() => DOCUMENTS_URL);

  async upload(file: File, links: DocumentLinkInput): Promise<DocumentSummary> {
    let params = new HttpParams();
    if (links.itemId !== null) {
      params = params.set('itemId', links.itemId);
    }
    if (links.journalEntryId !== null) {
      params = params.set('journalEntryId', links.journalEntryId);
    }
    const headers = new HttpHeaders({
      'Content-Type': file.type,
      'X-Document-Name': encodeURIComponent(file.name),
    });
    const document = await firstValueFrom(
      this.http.post<DocumentSummary>(DOCUMENTS_URL, file, { headers, params }),
    );
    this.list.reload();
    return document;
  }

  async download(id: number): Promise<Blob> {
    return firstValueFrom(
      this.http.get(`${DOCUMENTS_URL}/${id}/content`, { responseType: 'blob' }),
    );
  }

  async delete(id: number): Promise<void> {
    await firstValueFrom(this.http.delete<void>(`${DOCUMENTS_URL}/${id}`));
    this.list.reload();
  }
}
