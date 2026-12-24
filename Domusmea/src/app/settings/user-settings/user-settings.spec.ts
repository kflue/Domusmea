import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { UserList, UserSummary } from '../../../shared/auth';
import { AuthApi } from '../../auth/auth-api';
import { UserSettings } from './user-settings';

const USERS_URL = '/api/users';
const anna: UserSummary = {
  id: 1,
  username: 'anna',
  roleId: 1,
  role: 'Owner',
  setupRequired: false,
  createdAt: '2026-01-01T00:00:00.000Z',
};
const ben: UserSummary = {
  ...anna,
  id: 2,
  username: 'ben',
  roleId: 2,
  role: 'Member',
  setupRequired: true,
};
const list: UserList = {
  users: [anna, ben],
  roles: [
    { id: 1, name: 'Owner' },
    { id: 2, name: 'Member' },
    { id: 3, name: 'Viewer' },
  ],
};

async function settle() {
  await new Promise((resolve) => setTimeout(resolve));
  TestBed.tick();
}

describe('UserSettings', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: AuthApi,
          useValue: { can: () => true, activeUser: () => ({ username: 'anna' }) },
        },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  async function render(initial: UserList = list) {
    const fixture = TestBed.createComponent(UserSettings);
    TestBed.tick();
    http.expectOne(USERS_URL).flush(initial);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const type = async (id: string, value: string) => {
      const input = element.querySelector<HTMLInputElement>(`#${id}`)!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
      await fixture.whenStable();
    };
    return { fixture, element, type };
  }

  it('lists shared users and creates another member', async () => {
    const { fixture, element, type } = await render();
    expect(element.textContent).toContain('anna');
    expect(element.textContent).toContain('ben');

    await type('new-username', 'emma');
    await type('temporary-password', 'a temporary password');
    const submit = [...element.querySelectorAll<HTMLButtonElement>('button')].find((button) =>
      button.textContent?.includes('Add user'),
    )!;
    submit.click();
    await fixture.whenStable();

    const request = http.expectOne({ method: 'POST', url: USERS_URL });
    expect(request.request.body).toEqual({
      username: 'emma',
      password: 'a temporary password',
      roleId: 2,
    });
    const emma = { ...ben, id: 3, username: 'emma' };
    request.flush(emma);
    await settle();
    http.expectOne(USERS_URL).flush({ ...list, users: [...list.users, emma] });
    await settle();
    await fixture.whenStable();

    expect(element.textContent).toContain('User created.');
  });

  it('changes a role through the API', async () => {
    const { fixture, element } = await render();
    const select = element.querySelector<HTMLSelectElement>('select[aria-label="Role for ben"]')!;
    select.value = '3';
    select.dispatchEvent(new Event('change'));
    await fixture.whenStable();

    const request = http.expectOne({ method: 'PUT', url: `${USERS_URL}/2/role` });
    expect(request.request.body).toEqual({ roleId: 3 });
    request.flush({ ...ben, roleId: 3, role: 'Viewer' });
    await settle();
    http.expectOne(USERS_URL).flush(list);
    await settle();
    await fixture.whenStable();

    expect(element.textContent).toContain('Role updated for ben.');
  });
});
