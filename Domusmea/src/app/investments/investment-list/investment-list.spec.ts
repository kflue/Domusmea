import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import {
  buildInvestmentPlan,
  InvestmentGoal,
  InvestmentPlannerList,
  ReserveContribution,
} from '../../../shared/investments';
import { AuthApi } from '../../auth/auth-api';
import { InvestmentListPage } from './investment-list';

const TS = '2026-01-01T00:00:00.000Z';
const GOAL: InvestmentGoal = {
  id: 1,
  title: 'Replace heat pump',
  itemId: 4,
  itemName: 'Heat pump',
  targetDate: '2027-12-31',
  estimatedCostRappen: 120_000,
  notes: 'Obtain three quotes',
  createdAt: TS,
  updatedAt: TS,
};
const CONTRIBUTIONS: ReserveContribution[] = [
  {
    id: 2,
    goalId: 1,
    amountRappen: 30_000,
    contributionDate: '2026-06-30',
    notes: 'Second reserve',
    createdAt: TS,
    updatedAt: TS,
  },
  {
    id: 3,
    goalId: 1,
    amountRappen: 20_000,
    contributionDate: '2026-01-01',
    notes: 'First reserve',
    createdAt: TS,
    updatedAt: TS,
  },
];
const PLAN = buildInvestmentPlan(GOAL, CONTRIBUTIONS, '2026-12-28');
const LIST: InvestmentPlannerList = {
  today: '2026-12-28',
  goals: [PLAN],
  items: [{ id: 4, name: 'Heat pump' }],
};

async function settle() {
  await new Promise((resolve) => setTimeout(resolve));
  TestBed.tick();
}

describe('InvestmentListPage', () => {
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

  async function render(response: InvestmentPlannerList = LIST) {
    const fixture = TestBed.createComponent(InvestmentListPage);
    document.body.appendChild(fixture.nativeElement);
    TestBed.tick();
    http.expectOne('/api/investments').flush(response);
    await fixture.whenStable();
    return fixture;
  }

  it('shows reserve calculations, progress, status and contribution history', async () => {
    const fixture = await render();
    const element = fixture.nativeElement as HTMLElement;
    const text = element.textContent ?? '';

    expect(text).toContain('Replace heat pump');
    expect(text).toContain('Heat pump');
    expect(text).toContain('Obtain three quotes');
    expect(text).toContain('Planned');
    expect(text).toContain("1'200.00");
    expect(text).toContain('500.00');
    expect(text).toContain('700.00');
    expect(text).toContain('58.34');
    expect(text).toContain('41.7%');
    expect(text).toContain('12 months remaining');
    expect(element.querySelector('[role="progressbar"]')?.getAttribute('aria-valuenow')).toBe(
      '41.7',
    );
    const rows = element.querySelectorAll('tbody tr');
    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toContain('30.06.2026');
    expect(rows[0].textContent).toContain('300.00');
    expect(rows[1].textContent).toContain('First reserve');
  });

  it('hides all write controls from read-only users', async () => {
    auth.can.mockImplementation((permission: string) => permission === 'items:read');
    const fixture = await render();
    const element = fixture.nativeElement as HTMLElement;

    expect(element.textContent).toContain('Replace heat pump');
    expect(element.textContent).not.toContain('Add investment goal');
    expect(element.querySelector('[aria-label="Add reserve to Replace heat pump"]')).toBeNull();
    expect(element.querySelector('[aria-label="Edit Replace heat pump"]')).toBeNull();
    expect(element.querySelector('[aria-label="Delete Replace heat pump"]')).toBeNull();
    expect(element.querySelector('[aria-label^="Edit Reserve"]')).toBeNull();
    expect(element.querySelector('[aria-label^="Delete Reserve"]')).toBeNull();
  });

  it('confirms goal deletion and focuses the heading when the list becomes empty', async () => {
    const fixture = await render();
    const element = fixture.nativeElement as HTMLElement;
    const button = (label: string) =>
      element.querySelector<HTMLButtonElement>(`[aria-label="${label}"]`);

    button('Delete Replace heat pump')!.click();
    await fixture.whenStable();
    button('Confirm: delete Replace heat pump')!.click();
    http.expectOne({ method: 'DELETE', url: '/api/investments/1' }).flush(null);
    await settle();
    http.expectOne('/api/investments').flush({ ...LIST, goals: [] });
    await fixture.whenStable();

    expect(element.textContent).toContain('No investment goals yet.');
    expect(document.activeElement).toBe(element.querySelector('#investments-heading'));
  });

  it('deletes a contribution and focuses its goal', async () => {
    const fixture = await render();
    const element = fixture.nativeElement as HTMLElement;
    const button = (label: string) =>
      element.querySelector<HTMLButtonElement>(`[aria-label="${label}"]`);

    button('Delete Reserve 30.06.2026')!.click();
    await fixture.whenStable();
    button('Confirm: delete Reserve 30.06.2026')!.click();
    http.expectOne({ method: 'DELETE', url: '/api/investments/1/contributions/2' }).flush(null);
    await settle();
    http.expectOne('/api/investments').flush(LIST);
    await fixture.whenStable();

    expect(document.activeElement).toBe(element.querySelector('#goal-1'));
  });

  it('shows an empty state without goal cards', async () => {
    const fixture = await render({ ...LIST, goals: [] });
    const element = fixture.nativeElement as HTMLElement;

    expect(element.textContent).toContain('No investment goals yet.');
    expect(element.querySelector('[aria-labelledby="goal-1"]')).toBeNull();
  });
});
