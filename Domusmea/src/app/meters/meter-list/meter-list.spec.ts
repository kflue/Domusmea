import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import {
  analyzeMeterReadings,
  MeterList,
  MeterReading,
  MeteredCommodity,
} from '../../../shared/meters';
import { AuthApi } from '../../auth/auth-api';
import { MeterListPage } from './meter-list';

const TS = '2026-01-01T00:00:00.000Z';
function reading(
  id: number,
  commodity: MeteredCommodity,
  readDate: string,
  valueMilli: number,
): MeterReading {
  return { id, commodity, readDate, valueMilli, notes: null, createdAt: TS, updatedAt: TS };
}

const READINGS = [
  reading(1, 'electricity', '2026-01-01', 0),
  reading(2, 'electricity', '2026-01-02', 10_000),
  reading(3, 'electricity', '2026-01-03', 20_000),
  reading(4, 'electricity', '2026-01-04', 30_000),
  reading(5, 'electricity', '2026-01-05', 50_000),
  reading(6, 'water', '2026-01-01', 5_000),
];
const LIST: MeterList = { readings: READINGS, insights: analyzeMeterReadings(READINGS) };
const EMPTY: MeterList = { readings: [], insights: analyzeMeterReadings([]) };

async function settle() {
  await new Promise((resolve) => setTimeout(resolve));
  TestBed.tick();
}

describe('MeterListPage', () => {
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

  async function render(response: MeterList = LIST) {
    const fixture = TestBed.createComponent(MeterListPage);
    document.body.appendChild(fixture.nativeElement);
    TestBed.tick();
    http.expectOne('/api/meters').flush(response);
    await fixture.whenStable();
    return fixture;
  }

  it('shows forecasts, anomalies and normalized consumption', async () => {
    const fixture = await render();
    const element = fixture.nativeElement as HTMLElement;
    const text = element.textContent ?? '';

    expect(text).toContain('Consumption forecast');
    expect(text).toContain('Next 30 days');
    expect(text).toMatch(/300\s*kWh/);
    expect(text).toMatch(/3['’]650\s*kWh/);
    expect(text).toContain('High consumption');
    expect(text).toContain('Earlier median:');
    expect(element.querySelector('tbody')?.textContent).toMatch(/20\s*kWh/);
    expect(element.querySelector('tbody')?.textContent).toMatch(/20\s*kWh\/day/);
    expect(element.querySelector('tbody')?.textContent).toContain('Water');
  });

  it('confirms deletion and keeps focus on the heading', async () => {
    const fixture = await render();
    const element = fixture.nativeElement as HTMLElement;
    const button = (label: string) =>
      element.querySelector<HTMLButtonElement>(`[aria-label="${label}"]`);

    button('Delete Electricity 05.01.2026')!.click();
    await fixture.whenStable();
    button('Confirm: delete Electricity 05.01.2026')!.click();
    http.expectOne({ method: 'DELETE', url: '/api/meters/5' }).flush(null);
    await settle();
    http.expectOne('/api/meters').flush(EMPTY);
    await fixture.whenStable();

    expect(document.activeElement).toBe(element.querySelector('#meters-heading'));
  });

  it('hides write controls from read-only users', async () => {
    auth.can.mockImplementation((permission: string) => permission === 'finance:read');
    const fixture = await render();
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('[aria-label="Edit Electricity 05.01.2026"]')).toBeNull();
    expect(element.querySelector('[aria-label="Delete Electricity 05.01.2026"]')).toBeNull();
    expect(element.textContent).not.toContain('Add meter reading');
    expect(element.textContent).toContain('Consumption forecast');
  });

  it('shows an empty state without forecasts or a table', async () => {
    const fixture = await render(EMPTY);
    const element = fixture.nativeElement as HTMLElement;
    expect(element.textContent).toContain('No meter readings yet.');
    expect(element.querySelector('table')).toBeNull();
    expect(element.textContent).not.toContain('Consumption forecast');
  });
});
