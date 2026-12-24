import { Component, inject } from '@angular/core';
import { AuthApi } from '../auth/auth-api';
import { AccountSettings } from './account-settings/account-settings';
import { EmailSettingsPage } from './email-settings/email-settings';
import { SharedDataSettings } from './shared-data-settings/shared-data-settings';
import { UserSettings } from './user-settings/user-settings';

/** The Settings page (`/settings`): users, shared data, emails, then sign-in and security. */
@Component({
  selector: 'app-settings-page',
  imports: [EmailSettingsPage, AccountSettings, SharedDataSettings, UserSettings],
  template: `
    <div class="mx-auto max-w-2xl">
      <h1 class="mb-4 text-2xl font-semibold">Settings</h1>
      <div class="grid gap-12">
        @if (auth.can('users:manage')) {
          <app-user-settings />
        }
        <app-shared-data-settings />
        <app-email-settings />
        <app-account-settings />
      </div>
    </div>
  `,
})
export class SettingsPage {
  protected readonly auth = inject(AuthApi);
}
