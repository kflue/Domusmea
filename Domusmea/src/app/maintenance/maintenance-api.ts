import { HttpClient, httpResource } from '@angular/common/http';
import { inject, Service } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { MaintenanceInput, MaintenanceList, MaintenanceTask } from '../../shared/maintenance';

export const MAINTENANCE_URL = '/api/maintenance';

@Service()
export class MaintenanceApi {
  private readonly http = inject(HttpClient);

  readonly list = httpResource<MaintenanceList>(() => MAINTENANCE_URL);

  async create(input: MaintenanceInput): Promise<MaintenanceTask> {
    const task = await firstValueFrom(this.http.post<MaintenanceTask>(MAINTENANCE_URL, input));
    this.list.reload();
    return task;
  }

  async update(id: number, input: MaintenanceInput): Promise<MaintenanceTask> {
    const task = await firstValueFrom(
      this.http.put<MaintenanceTask>(`${MAINTENANCE_URL}/${id}`, input),
    );
    this.list.reload();
    return task;
  }

  async complete(id: number, completedDate?: string): Promise<MaintenanceTask> {
    const task = await firstValueFrom(
      this.http.post<MaintenanceTask>(
        `${MAINTENANCE_URL}/${id}/complete`,
        completedDate ? { completedDate } : {},
      ),
    );
    this.list.reload();
    return task;
  }

  async delete(id: number): Promise<void> {
    await firstValueFrom(this.http.delete<void>(`${MAINTENANCE_URL}/${id}`));
    this.list.reload();
  }
}
