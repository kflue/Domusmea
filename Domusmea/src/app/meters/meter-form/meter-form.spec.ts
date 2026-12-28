import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { analyzeMeterReadings, MeterList, MeterReading } from '../../../shared/meters';
import { MeterForm } from './meter-form';

const EMPTY: MeterList = { readings: [], insights: analyzeMeterReadings([]) };
const EXISTING: MeterReading = {
  id: 7,
  commodity: 'water',
  valueMilli: 1_234_500,
  readDate: '2026-12-01',
  notes: 'Main meter',
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
};

async function settle() {
  await new Promise((resolve) => setTimeout(resolve));
  TestBed.tick();
}

describe('MeterForm', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  async function render(existing?: MeterReading) {
    const fixture = TestBed.createComponent(MeterForm);
    if (existing) {
      fixture.componentRef.setInput('id', String(existing.id));
    }
    TestBed.tick();
    http.expectOne('/api/meters').flush(EMPTY);
    if (existing) {
      http.expectOne(`/api/meters/${existing.id}`).flush(existing);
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

  it('rejects missing and invalid values without calling the mutation API', async () => {
    const { element, type, save } = await render();
    await type('#value', '1.2345');
    await type('#readDate', '');
    await save();

    expect(element.textContent).toContain(
      'Enter a non-negative amount with at most three decimal places.',
    );
    expect(element.textContent).toContain('Enter the reading date.');
    expect(element.querySelector('#value')?.getAttribute('aria-invalid')).toBe('true');

    await type('#value', '');
    await save();
    expect(element.textContent).toContain('Enter the meter reading.');
  });

  it('posts the converted reading and reloads the list', async () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const { fixture, element, type, save } = await render();
    await type('#commodity', 'water');
    await type('#value', "1'234.5");
    await type('#readDate', '2026-12-01');
    await type('#notes', '  Main meter  ');
    await save();

    const request = http.expectOne({ method: 'POST', url: '/api/meters' });
    expect(request.request.body).toEqual({
      commodity: 'water',
      valueMilli: 1_234_500,
      readDate: '2026-12-01',
      notes: 'Main meter',
    });
    request.flush(EXISTING);
    await settle();
    http.expectOne('/api/meters').flush(EMPTY);
    await fixture.whenStable();
    expect(navigate).toHaveBeenCalledWith(['/meters']);
  });

  it('loads and updates an existing reading', async () => {
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const { fixture, element, type, save } = await render(EXISTING);
    expect(element.querySelector('h1')?.textContent).toContain('Edit meter reading');
    expect(element.querySelector<HTMLSelectElement>('#commodity')?.value).toBe('water');
    expect(element.querySelector<HTMLInputElement>('#value')?.value).toBe('1234.5');

    await type('#notes', 'Checked');
    await save();
    const request = http.expectOne({ method: 'PUT', url: '/api/meters/7' });
    expect(request.request.body).toMatchObject({ commodity: 'water', notes: 'Checked' });
    request.flush(EXISTING);
    await settle();
    http.expectOne('/api/meters').flush(EMPTY);
  });

  it('explains a duplicate or server-side validation error', async () => {
    const { fixture, element, type, save } = await render();
    await type('#value', '1234');
    await type('#readDate', '2026-12-01');
    await save();

    http
      .expectOne({ method: 'POST', url: '/api/meters' })
      .flush({ error: 'invalid' }, { status: 400, statusText: 'Bad Request' });
    await settle();
    await fixture.whenStable();
    expect(element.querySelector('[role="alert"]')?.textContent).toContain(
      'only one reading per date',
    );
  });
});
