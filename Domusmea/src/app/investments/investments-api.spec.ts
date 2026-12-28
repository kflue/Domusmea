import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import {
  InvestmentGoalInput,
  InvestmentPlannerList,
  ReserveContributionInput,
} from '../../shared/investments';
import { InvestmentsApi } from './investments-api';

const GOAL: InvestmentGoalInput = {
  title: 'Replace heat pump',
  itemId: 1,
  targetDate: '2027-12-31',
  estimatedCostRappen: 120_000,
  notes: null,
};
const CONTRIBUTION: ReserveContributionInput = {
  amountRappen: 20_000,
  contributionDate: '2026-01-01',
  notes: null,
};
const EMPTY: InvestmentPlannerList = { today: '2026-12-28', goals: [], items: [] };

async function settle() {
  await new Promise((resolve) => setTimeout(resolve));
  TestBed.tick();
}

describe('InvestmentsApi', () => {
  let http: HttpTestingController;
  let api: InvestmentsApi;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    api = TestBed.inject(InvestmentsApi);
    TestBed.tick();
    http.expectOne('/api/investments').flush(EMPTY);
  });

  afterEach(() => http.verify());

  it('creates, updates and deletes goals, reloading the list after each', async () => {
    const created = api.createGoal(GOAL);
    const post = http.expectOne({ method: 'POST', url: '/api/investments' });
    expect(post.request.body).toEqual(GOAL);
    post.flush({ id: 1 });
    await created;
    await settle();
    http.expectOne('/api/investments').flush(EMPTY);

    const updated = api.updateGoal(1, GOAL);
    http.expectOne({ method: 'PUT', url: '/api/investments/1' }).flush({ id: 1 });
    await updated;
    await settle();
    http.expectOne('/api/investments').flush(EMPTY);

    const deleted = api.deleteGoal(1);
    http.expectOne({ method: 'DELETE', url: '/api/investments/1' }).flush(null);
    await deleted;
    await settle();
    http.expectOne('/api/investments').flush(EMPTY);
  });

  it('creates, updates and deletes contributions, reloading the list after each', async () => {
    const created = api.createContribution(1, CONTRIBUTION);
    const post = http.expectOne({ method: 'POST', url: '/api/investments/1/contributions' });
    expect(post.request.body).toEqual(CONTRIBUTION);
    post.flush({ id: 1 });
    await created;
    await settle();
    http.expectOne('/api/investments').flush(EMPTY);

    const updated = api.updateContribution(1, 2, CONTRIBUTION);
    http.expectOne({ method: 'PUT', url: '/api/investments/1/contributions/2' }).flush({ id: 1 });
    await updated;
    await settle();
    http.expectOne('/api/investments').flush(EMPTY);

    const deleted = api.deleteContribution(1, 2);
    http.expectOne({ method: 'DELETE', url: '/api/investments/1/contributions/2' }).flush(null);
    await deleted;
    await settle();
    http.expectOne('/api/investments').flush(EMPTY);
  });
});
