import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MaintenanceInput, MaintenanceList } from '../../shared/maintenance';
import { MaintenanceApi } from './maintenance-api';

const INPUT: MaintenanceInput = {
  title: 'Service heat pump',
  itemId: 1,
  intervalMonths: 12,
  nextDueDate: '2027-01-01',
  notes: null,
  active: true,
};
const EMPTY: MaintenanceList = { today: '2026-11-01', tasks: [], items: [] };

async function settle() {
  await new Promise((resolve) => setTimeout(resolve));
  TestBed.tick();
}

describe('MaintenanceApi', () => {
  let http: HttpTestingController;
  let api: MaintenanceApi;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    api = TestBed.inject(MaintenanceApi);
    TestBed.tick();
    http.expectOne('/api/maintenance').flush(EMPTY);
  });

  afterEach(() => http.verify());

  it('creates, updates, completes and deletes tasks, reloading the list after each', async () => {
    const created = api.create(INPUT);
    const post = http.expectOne({ method: 'POST', url: '/api/maintenance' });
    expect(post.request.body).toEqual(INPUT);
    post.flush({ id: 1 });
    expect(await created).toEqual({ id: 1 });
    await settle();
    http.expectOne('/api/maintenance').flush(EMPTY);

    const updated = api.update(1, INPUT);
    http.expectOne({ method: 'PUT', url: '/api/maintenance/1' }).flush({ id: 1 });
    await updated;
    await settle();
    http.expectOne('/api/maintenance').flush(EMPTY);

    const completed = api.complete(1, '2026-11-01');
    const complete = http.expectOne({ method: 'POST', url: '/api/maintenance/1/complete' });
    expect(complete.request.body).toEqual({ completedDate: '2026-11-01' });
    complete.flush({ id: 1 });
    await completed;
    await settle();
    http.expectOne('/api/maintenance').flush(EMPTY);

    const deleted = api.delete(1);
    http.expectOne({ method: 'DELETE', url: '/api/maintenance/1' }).flush(null);
    await deleted;
    await settle();
    http.expectOne('/api/maintenance').flush(EMPTY);
  });

  it('uses the server date when no completion date is supplied', async () => {
    const completed = api.complete(1);
    const request = http.expectOne({ method: 'POST', url: '/api/maintenance/1/complete' });
    expect(request.request.body).toEqual({});
    request.flush({ id: 1 });
    await completed;
    await settle();
    http.expectOne('/api/maintenance').flush(EMPTY);
  });
});
