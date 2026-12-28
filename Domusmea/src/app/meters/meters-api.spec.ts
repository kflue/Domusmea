import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { analyzeMeterReadings, MeterList, MeterReadingInput } from '../../shared/meters';
import { MetersApi } from './meters-api';

const INPUT: MeterReadingInput = {
  commodity: 'electricity',
  valueMilli: 1_234_500,
  readDate: '2026-12-01',
  notes: null,
};
const EMPTY: MeterList = { readings: [], insights: analyzeMeterReadings([]) };

async function settle() {
  await new Promise((resolve) => setTimeout(resolve));
  TestBed.tick();
}

describe('MetersApi', () => {
  let http: HttpTestingController;
  let api: MetersApi;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    api = TestBed.inject(MetersApi);
    TestBed.tick();
    http.expectOne('/api/meters').flush(EMPTY);
  });

  afterEach(() => http.verify());

  it('creates, updates and deletes readings, reloading the list after each', async () => {
    const created = api.create(INPUT);
    const post = http.expectOne({ method: 'POST', url: '/api/meters' });
    expect(post.request.body).toEqual(INPUT);
    post.flush({ id: 1 });
    expect(await created).toEqual({ id: 1 });
    await settle();
    http.expectOne('/api/meters').flush(EMPTY);

    const updated = api.update(1, INPUT);
    http.expectOne({ method: 'PUT', url: '/api/meters/1' }).flush({ id: 1 });
    await updated;
    await settle();
    http.expectOne('/api/meters').flush(EMPTY);

    const deleted = api.delete(1);
    http.expectOne({ method: 'DELETE', url: '/api/meters/1' }).flush(null);
    await deleted;
    await settle();
    http.expectOne('/api/meters').flush(EMPTY);
  });
});
