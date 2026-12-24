import { HttpClient, HttpResponse } from '@angular/common/http';
import { inject, Service } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { BackupDownloadInput, BackupRestoreInput } from '../../../shared/backup';

const BACKUP_URL = '/api/settings/backup';

@Service()
export class BackupApi {
  private readonly http = inject(HttpClient);

  async download(input: BackupDownloadInput): Promise<HttpResponse<Blob>> {
    return firstValueFrom(
      this.http.post(`${BACKUP_URL}/download`, input, {
        observe: 'response',
        responseType: 'blob',
      }),
    );
  }

  async restore(input: BackupRestoreInput): Promise<void> {
    await firstValueFrom(this.http.post<void>(`${BACKUP_URL}/restore`, input));
  }

  async export(): Promise<HttpResponse<Blob>> {
    return firstValueFrom(
      this.http.get(`${BACKUP_URL}/export`, { observe: 'response', responseType: 'blob' }),
    );
  }
}
