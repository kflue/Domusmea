import { HttpClient, httpResource } from '@angular/common/http';
import { inject, Service } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { CreateUserInput, UpdateUserRoleInput, UserList, UserSummary } from '../../../shared/auth';

const USERS_URL = '/api/users';

@Service()
export class UserApi {
  private readonly http = inject(HttpClient);

  readonly list = httpResource<UserList>(() => USERS_URL);

  async create(input: CreateUserInput): Promise<UserSummary> {
    const user = await firstValueFrom(this.http.post<UserSummary>(USERS_URL, input));
    this.list.reload();
    return user;
  }

  async updateRole(id: number, input: UpdateUserRoleInput): Promise<UserSummary> {
    const user = await firstValueFrom(this.http.put<UserSummary>(`${USERS_URL}/${id}/role`, input));
    this.list.reload();
    return user;
  }

  async delete(id: number): Promise<void> {
    await firstValueFrom(this.http.delete<void>(`${USERS_URL}/${id}`));
    this.list.reload();
  }
}
