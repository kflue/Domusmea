import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { MaintenanceList, MaintenanceTask } from '../../../shared/maintenance';
import { AuthApi } from '../../auth/auth-api';
import { MaintenanceListPage } from './maintenance-list';

const TASK: MaintenanceTask = {
  id: 1,
  title: 'Service heat pump',
  itemId: 4,
  itemName: 'Heat pump',
  intervalMonths: 12,
  nextDueDate: '2026-10-01',
  lastCompletedDate: '2025-10-01',
  notes: 'Replace the filter',
  active: true,
  createdAt: '2025-01-01T10:00:00.000Z',
  updatedAt: '2025-10-01T10:00:00.000Z',
};
const LIST: MaintenanceList = {
  today: '2026-11-01',
  tasks: [TASK],
  items: [{ id: 4, name: 'Heat pump' }],
};

async function settle() {
  await new Promise((resolve) => setTimeout(resolve));
  TestBed.tick();
}

describe('MaintenanceListPage', () => {
  let http: HttpTestingController;
  let auth: { can: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    auth = { can: vi.fn(() => true) };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthApi, useValue: auth },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    document.body.innerHTML = '';
  });

  async function render(response: MaintenanceList = LIST) {
    const fixture = TestBed.createComponent(MaintenanceListPage);
    document.body.appendChild(fixture.nativeElement);
    TestBed.tick();
    http.expectOne('/api/maintenance').flush(response);
    await fixture.whenStable();
    return fixture;
  }

  it('shows recurrence, dates, item, notes and the calculated status', async () => {
    const fixture = await render({
      ...LIST,
      tasks: [
        TASK,
        { ...TASK, id: 2, title: 'Due today', nextDueDate: '2026-11-01' },
        { ...TASK, id: 3, title: 'Due soon', nextDueDate: '2026-11-15' },
        { ...TASK, id: 4, title: 'Later', nextDueDate: '2027-01-01' },
        { ...TASK, id: 5, title: 'Paused', active: false },
      ],
    });
    const element = fixture.nativeElement as HTMLElement;
    const text = element.querySelector('tbody')?.textContent ?? '';

    expect(text).toContain('Service heat pump');
    expect(text).toContain('Heat pump');
    expect(text).toContain('Replace the filter');
    expect(text).toContain('Yearly');
    expect(text).toContain('01.10.2026');
    expect(text).toContain('01.10.2025');
    expect(text).toContain('Overdue');
    expect(text).toContain('Due today');
    expect(text).toContain('Due soon');
    expect(text).toContain('Scheduled');
    expect(text).toContain('Paused');
    expect(element.querySelector<HTMLInputElement>('#completion-date')?.value).toBe('2026-11-01');
  });

  it('completes a task on the selected date and reloads the list', async () => {
    const fixture = await render();
    const element = fixture.nativeElement as HTMLElement;
    const date = element.querySelector<HTMLInputElement>('#completion-date')!;
    date.value = '2026-10-15';
    date.dispatchEvent(new Event('input'));
    await fixture.whenStable();

    element.querySelector<HTMLButtonElement>('[aria-label="Complete Service heat pump"]')!.click();
    const request = http.expectOne({ method: 'POST', url: '/api/maintenance/1/complete' });
    expect(request.request.body).toEqual({ completedDate: '2026-10-15' });
    request.flush({ ...TASK, lastCompletedDate: '2026-10-15', nextDueDate: '2027-10-01' });
    await settle();
    http.expectOne('/api/maintenance').flush(LIST);
    await fixture.whenStable();

    expect(element.querySelector('[role="status"]')?.textContent).toContain(
      'The next due date is 01.10.2027.',
    );
  });

  it('confirms deletion and keeps focus on the heading', async () => {
    const fixture = await render();
    const element = fixture.nativeElement as HTMLElement;
    const button = (label: string) =>
      element.querySelector<HTMLButtonElement>(`[aria-label="${label}"]`);

    button('Delete Service heat pump')!.click();
    await fixture.whenStable();
    button('Confirm: delete Service heat pump')!.click();
    http.expectOne({ method: 'DELETE', url: '/api/maintenance/1' }).flush(null);
    await settle();
    http.expectOne('/api/maintenance').flush({ ...LIST, tasks: [] });
    await fixture.whenStable();

    expect(document.activeElement).toBe(element.querySelector('#maintenance-heading'));
  });

  it('hides all write controls from read-only users', async () => {
    auth.can.mockImplementation((permission: string) => permission === 'maintenance:read');
    const fixture = await render();
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('#completion-date')).toBeNull();
    expect(element.querySelector('[aria-label="Complete Service heat pump"]')).toBeNull();
    expect(element.querySelector('[aria-label="Edit Service heat pump"]')).toBeNull();
    expect(element.querySelector('[aria-label="Delete Service heat pump"]')).toBeNull();
    expect(element.textContent).toContain('Service heat pump');
    expect(element.textContent).not.toContain('Add maintenance task');
  });

  it('shows an empty state without a table', async () => {
    const fixture = await render({ ...LIST, tasks: [] });
    const element = fixture.nativeElement as HTMLElement;
    expect(element.textContent).toContain('No maintenance tasks yet.');
    expect(element.querySelector('table')).toBeNull();
  });
});
