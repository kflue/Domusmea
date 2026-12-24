import { HttpClient, HttpResponse } from '@angular/common/http';
import { inject, Service } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { SharedDataRestoreInput } from '../../../shared/shared-data';

const SHARED_DATA_URL = '/api/settings/shared-data';

@Service()
export class SharedDataApi {
  private readonly http = inject(HttpClient);

  async export(): Promise<HttpResponse<Blob>> {
    return firstValueFrom(
      this.http.get(`${SHARED_DATA_URL}/export`, { observe: 'response', responseType: 'blob' }),
    );
  }

  async restore(input: SharedDataRestoreInput): Promise<void> {
    await firstValueFrom(this.http.post<void>(`${SHARED_DATA_URL}/restore`, input));
  }
}
