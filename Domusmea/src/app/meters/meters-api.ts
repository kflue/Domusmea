import { HttpClient, httpResource } from '@angular/common/http';
import { inject, Service } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { MeterList, MeterReading, MeterReadingInput } from '../../shared/meters';

export const METERS_URL = '/api/meters';

@Service()
export class MetersApi {
  private readonly http = inject(HttpClient);

  readonly list = httpResource<MeterList>(() => METERS_URL);

  async create(input: MeterReadingInput): Promise<MeterReading> {
    const reading = await firstValueFrom(this.http.post<MeterReading>(METERS_URL, input));
    this.list.reload();
    return reading;
  }

  async update(id: number, input: MeterReadingInput): Promise<MeterReading> {
    const reading = await firstValueFrom(this.http.put<MeterReading>(`${METERS_URL}/${id}`, input));
    this.list.reload();
    return reading;
  }

  async delete(id: number): Promise<void> {
    await firstValueFrom(this.http.delete<void>(`${METERS_URL}/${id}`));
    this.list.reload();
  }
}
