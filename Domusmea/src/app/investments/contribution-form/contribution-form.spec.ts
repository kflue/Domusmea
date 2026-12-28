import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import {
  buildInvestmentPlan,
  InvestmentGoal,
  InvestmentPlannerList,
  ReserveContribution,
} from '../../../shared/investments';
import { ContributionForm } from './contribution-form';

const TS = '2026-01-01T00:00:00.000Z';
const GOAL: InvestmentGoal = {
  id: 1,
  title: 'Replace heat pump',
  itemId: null,
  itemName: null,
  targetDate: '2027-12-31',
  estimatedCostRappen: 120_000,
  notes: null,
  createdAt: TS,
  updatedAt: TS,
};
const CONTRIBUTION: ReserveContribution = {
  id: 3,
  goalId: 1,
  amountRappen: 20_000,
  contributionDate: '2026-01-01',
  notes: 'First reserve',
  createdAt: TS,
  updatedAt: TS,
};
const PLAN = buildInvestmentPlan(GOAL, [CONTRIBUTION], '2026-12-28');
const LIST: InvestmentPlannerList = { today: '2026-12-28', goals: [], items: [] };

async function settle() {
  await new Promise((resolve) => setTimeout(resolve));
  TestBed.tick();
}

describe('ContributionForm', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  async function render(contributionId?: number) {
    const fixture = TestBed.createComponent(ContributionForm);
    fixture.componentRef.setInput('id', '1');
    if (contributionId !== undefined) {
      fixture.componentRef.setInput('contributionId', String(contributionId));
    }
    TestBed.tick();
    http.expectOne('/api/investments').flush(LIST);
    http.expectOne('/api/investments/1').flush(PLAN);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const type = async (selector: string, value: string) => {
      const input = element.querySelector<HTMLInputElement | HTMLTextAreaElement>(selector)!;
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

  it('rejects missing and invalid contribution fields', async () => {
    const { element, type, save } = await render();
    await type('#amount', '0');
    await type('#contributionDate', '');
    await save();

    expect(element.textContent).toContain('Enter a positive CHF amount');
    expect(element.textContent).toContain('Enter the contribution date.');
  });

  it('posts a new contribution and reloads the planner', async () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const { fixture, element, type, save } = await render();
    await type('#amount', '500.25');
    await type('#contributionDate', '2026-12-28');
    await type('#notes', '  Monthly reserve  ');
    await save();

    const request = http.expectOne({ method: 'POST', url: '/api/investments/1/contributions' });
    expect(request.request.body).toEqual({
      amountRappen: 50_025,
      contributionDate: '2026-12-28',
      notes: 'Monthly reserve',
    });
    request.flush(PLAN);
    await settle();
    http.expectOne('/api/investments').flush(LIST);
    await fixture.whenStable();
    expect(navigate).toHaveBeenCalledWith(['/investments']);
  });

  it('loads and updates an existing contribution', async () => {
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const { fixture, element, type, save } = await render(3);
    expect(element.querySelector('h1')?.textContent).toContain('Edit reserve contribution');
    expect(element.querySelector<HTMLInputElement>('#amount')?.value).toBe('200.00');

    await type('#amount', '250');
    await save();
    const request = http.expectOne({
      method: 'PUT',
      url: '/api/investments/1/contributions/3',
    });
    expect(request.request.body).toMatchObject({ amountRappen: 25_000 });
    request.flush(PLAN);
    await settle();
    http.expectOne('/api/investments').flush(LIST);
  });

  it('explains when an edited contribution no longer exists', async () => {
    const { element } = await render(99);
    expect(element.textContent).toContain('This reserve contribution could not be found.');
    expect(element.querySelector('form')).toBeNull();
  });
});
