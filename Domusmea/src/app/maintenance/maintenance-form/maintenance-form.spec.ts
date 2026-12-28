import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { MaintenanceList, MaintenanceTask } from '../../../shared/maintenance';
import { MaintenanceForm } from './maintenance-form';

const LIST: MaintenanceList = {
  today: '2026-11-01',
  tasks: [],
  items: [
    { id: 5, name: 'Roof' },
    { id: 4, name: 'Boiler' },
  ],
};
const EXISTING: MaintenanceTask = {
  id: 7,
  title: 'Clean gutter',
  itemId: 5,
  itemName: 'Roof',
  intervalMonths: 6,
  nextDueDate: '2027-04-30',
  lastCompletedDate: '2026-10-31',
  notes: 'South side',
  active: false,
  createdAt: '2026-01-01T10:00:00.000Z',
  updatedAt: '2026-10-31T10:00:00.000Z',
};

async function settle() {
  await new Promise((resolve) => setTimeout(resolve));
  TestBed.tick();
}

describe('MaintenanceForm', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  async function render(existing?: MaintenanceTask) {
    const fixture = TestBed.createComponent(MaintenanceForm);
    if (existing) {
      fixture.componentRef.setInput('id', String(existing.id));
    }
    TestBed.tick();
    http.expectOne('/api/maintenance').flush(LIST);
    if (existing) {
      http.expectOne(`/api/maintenance/${existing.id}`).flush(existing);
    }
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const type = async (selector: string, value: string) => {
      const input = element.querySelector<
        HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
      >(selector)!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
      await fixture.whenStable();
    };
    const save = async () => {
      element.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
      await fixture.whenStable();
    };
    return { fixture, element, type, save };
  }

  it('rejects a blank title, invalid interval and missing due date without calling the API', async () => {
    const { element, type, save } = await render();
    await type('#title', '   ');
    await type('#intervalMonths', '0');
    await type('#nextDueDate', '');
    await save();

    expect(element.textContent).toContain('Describe the maintenance task.');
    expect(element.textContent).toContain('Enter a whole number from 1 to 120 months.');
    expect(element.textContent).toContain('Enter the next due date.');
    expect(element.querySelector('#title')?.getAttribute('aria-invalid')).toBe('true');
  });

  it('offers sorted items and posts the converted task', async () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const { fixture, element, type, save } = await render();
    const options = [...element.querySelectorAll<HTMLOptionElement>('#itemId option')];
    expect(options.map((option) => option.textContent?.trim())).toEqual(['None', 'Boiler', 'Roof']);

    await type('#title', '  Service boiler  ');
    await type('#itemId', '4');
    await type('#intervalMonths', '6');
    await type('#nextDueDate', '2027-05-01');
    await type('#notes', '  Replace filter  ');
    element.querySelector<HTMLInputElement>('#active')!.click();
    await fixture.whenStable();
    await save();

    const request = http.expectOne({ method: 'POST', url: '/api/maintenance' });
    expect(request.request.body).toEqual({
      title: 'Service boiler',
      itemId: 4,
      intervalMonths: 6,
      nextDueDate: '2027-05-01',
      notes: 'Replace filter',
      active: false,
    });
    request.flush({ id: 1 });
    await settle();
    http.expectOne('/api/maintenance').flush(LIST);
    await fixture.whenStable();
    expect(navigate).toHaveBeenCalledWith(['/maintenance']);
  });

  it('loads and updates an existing task, including its paused state', async () => {
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const { fixture, element, type, save } = await render(EXISTING);
    expect(element.querySelector('h1')?.textContent).toContain('Edit maintenance task');
    expect(element.querySelector<HTMLSelectElement>('#itemId')?.value).toBe('5');
    expect(element.querySelector<HTMLInputElement>('#intervalMonths')?.value).toBe('6');
    expect(element.querySelector<HTMLInputElement>('#active')?.checked).toBe(false);

    await type('#title', 'Clean all gutters');
    element.querySelector<HTMLInputElement>('#active')!.click();
    await fixture.whenStable();
    await save();

    const request = http.expectOne({ method: 'PUT', url: '/api/maintenance/7' });
    expect(request.request.body).toMatchObject({
      title: 'Clean all gutters',
      itemId: 5,
      intervalMonths: 6,
      active: true,
    });
    request.flush(EXISTING);
    await settle();
    http.expectOne('/api/maintenance').flush(LIST);
  });

  it('explains a server-side validation error', async () => {
    const { fixture, element, type, save } = await render();
    await type('#title', 'Service boiler');
    await type('#nextDueDate', '2027-05-01');
    await save();

    http
      .expectOne({ method: 'POST', url: '/api/maintenance' })
      .flush({ error: 'invalid' }, { status: 400, statusText: 'Bad Request' });
    await settle();
    await fixture.whenStable();
    expect(element.querySelector('[role="alert"]')?.textContent).toContain('check the entries');
  });
});
