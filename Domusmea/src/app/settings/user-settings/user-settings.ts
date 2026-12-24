import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, linkedSignal, signal } from '@angular/core';
import { MIN_PASSWORD_LENGTH, USERNAME_PATTERN, UserSummary } from '../../../shared/auth';
import { AuthApi } from '../../auth/auth-api';
import { UserApi } from './user-api';

@Component({
  selector: 'app-user-settings',
  templateUrl: './user-settings.html',
})
export class UserSettings {
  protected readonly api = inject(UserApi);
  protected readonly auth = inject(AuthApi);

  protected readonly minPasswordLength = MIN_PASSWORD_LENGTH;
  protected readonly model = linkedSignal(() => ({
    username: '',
    password: '',
    roleId:
      this.api.list.value()?.roles.find((role) => role.name === 'Member')?.id ??
      this.api.list.value()?.roles[0]?.id ??
      0,
  }));
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly status = signal('');
  protected readonly pendingDelete = signal<number | null>(null);

  protected setUsername(event: Event): void {
    const username = (event.target as HTMLInputElement).value;
    this.model.update((model) => ({ ...model, username }));
  }

  protected setPassword(event: Event): void {
    const password = (event.target as HTMLInputElement).value;
    this.model.update((model) => ({ ...model, password }));
  }

  protected setRole(event: Event): void {
    const roleId = Number((event.target as HTMLSelectElement).value);
    this.model.update((model) => ({ ...model, roleId }));
  }

  protected async create(event: Event): Promise<void> {
    event.preventDefault();
    this.error.set('');
    this.status.set('');
    const input = this.model();
    if (!USERNAME_PATTERN.test(input.username.trim())) {
      this.error.set('Use 3 to 32 letters, digits, “.”, “_” or “-” for the username.');
      return;
    }
    if (input.password.length < MIN_PASSWORD_LENGTH || !input.roleId) {
      this.error.set('Enter a temporary password and choose a role.');
      return;
    }
    this.busy.set(true);
    try {
      await this.api.create({
        username: input.username.trim(),
        password: input.password,
        roleId: input.roleId,
      });
      this.status.set('User created. They must choose new credentials at the first sign-in.');
    } catch (error) {
      this.error.set(errorText(error));
    } finally {
      this.busy.set(false);
    }
  }

  protected async changeRole(user: UserSummary, event: Event): Promise<void> {
    const roleId = Number((event.target as HTMLSelectElement).value);
    this.error.set('');
    this.status.set('');
    this.busy.set(true);
    try {
      await this.api.updateRole(user.id, { roleId });
      this.status.set(`Role updated for ${user.username}.`);
    } catch (error) {
      this.error.set(errorText(error));
    } finally {
      this.busy.set(false);
    }
  }

  protected async delete(user: UserSummary): Promise<void> {
    this.error.set('');
    this.status.set('');
    this.busy.set(true);
    try {
      await this.api.delete(user.id);
      this.pendingDelete.set(null);
      this.status.set(`User ${user.username} deleted. Shared data was kept.`);
    } catch (error) {
      this.error.set(errorText(error));
    } finally {
      this.busy.set(false);
    }
  }

  protected isSelf(user: UserSummary): boolean {
    return user.username.toLowerCase() === this.auth.activeUser()?.username.toLowerCase();
  }
}

function errorText(error: unknown): string {
  if (error instanceof HttpErrorResponse) {
    const body = error.error as {
      error?: string;
      fields?: Record<string, string[]>;
    } | null;
    if (body?.fields?.['username']) {
      return 'The username is already in use or invalid.';
    }
    if (body?.error === 'own-role' || body?.error === 'own-account') {
      return 'You cannot change or delete your own account here.';
    }
    if (body?.error === 'last-owner') {
      return 'The last Owner account must be kept.';
    }
  }
  return 'The user change could not be saved. Please try again.';
}
