import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import {
  buildInvestmentPlan,
  InvestmentGoal,
  InvestmentPlannerList,
} from '../../../shared/investments';
import { InvestmentForm } from './investment-form';

const TS = '2026-01-01T00:00:00.000Z';
const GOAL: InvestmentGoal = {
  id: 7,
  title: 'Replace heat pump',
  itemId: 1,
  itemName: 'Heat pump',
  targetDate: '2027-12-31',
  estimatedCostRappen: 120_000,
  notes: null,
  createdAt: TS,
  updatedAt: TS,
};
const PLAN = buildInvestmentPlan(GOAL, [], '2026-12-28');
const LIST: InvestmentPlannerList = {
  today: '2026-12-28',
  goals: [],
  items: [
    { id: 2, name: 'Roof' },
    { id: 1, name: 'Heat pump' },
  ],
};

async function settle() {
  await new Promise((resolve) => setTimeout(resolve));
  TestBed.tick();
}

describe('InvestmentForm', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  async function render(existing?: InvestmentGoal) {
    const fixture = TestBed.createComponent(InvestmentForm);
    if (existing) {
      fixture.componentRef.setInput('id', String(existing.id));
    }
    TestBed.tick();
    http.expectOne('/api/investments').flush(LIST);
    if (existing) {
      http
        .expectOne(`/api/investments/${existing.id}`)
        .flush(buildInvestmentPlan(existing, [], '2026-12-28'));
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

  it('rejects missing and invalid goal fields without calling the mutation API', async () => {
    const { element, type, save } = await render();
    await type('#title', '  ');
    await type('#estimatedCost', '0');
    await type('#targetDate', '');
    await save();

    expect(element.textContent).toContain('Enter the investment goal.');
    expect(element.textContent).toContain('Enter a positive CHF amount');
    expect(element.textContent).toContain('Enter the target date.');
  });

  it('offers sorted items and posts the converted goal', async () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const { fixture, element, type, save } = await render();
    const options = [...element.querySelectorAll<HTMLOptionElement>('#itemId option')];
    expect(options.map((option) => option.textContent?.trim())).toEqual([
      'None',
      'Heat pump',
      'Roof',
    ]);

    await type('#title', '  New roof  ');
    await type('#itemId', '2');
    await type('#targetDate', '2027-06-30');
    await type('#estimatedCost', "12'000.50");
    await type('#notes', '  Offer expected  ');
    await save();

    const request = http.expectOne({ method: 'POST', url: '/api/investments' });
    expect(request.request.body).toEqual({
      title: 'New roof',
      itemId: 2,
      targetDate: '2027-06-30',
      estimatedCostRappen: 1_200_050,
      notes: 'Offer expected',
    });
    request.flush(PLAN);
    await settle();
    http.expectOne('/api/investments').flush(LIST);
    await fixture.whenStable();
    expect(navigate).toHaveBeenCalledWith(['/investments']);
  });

  it('loads and updates an existing goal', async () => {
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const { fixture, element, type, save } = await render(GOAL);
    expect(element.querySelector('h1')?.textContent).toContain('Edit investment goal');
    expect(element.querySelector<HTMLInputElement>('#estimatedCost')?.value).toBe('1200.00');
    expect(element.querySelector<HTMLSelectElement>('#itemId')?.value).toBe('1');

    await type('#title', 'Updated heat pump');
    await save();
    const request = http.expectOne({ method: 'PUT', url: '/api/investments/7' });
    expect(request.request.body).toMatchObject({ title: 'Updated heat pump', itemId: 1 });
    request.flush(PLAN);
    await settle();
    http.expectOne('/api/investments').flush(LIST);
  });

  it('explains a server-side validation error', async () => {
    const { fixture, element, type, save } = await render();
    await type('#title', 'New roof');
    await type('#targetDate', '2027-06-30');
    await type('#estimatedCost', '12000');
    await save();

    http
      .expectOne({ method: 'POST', url: '/api/investments' })
      .flush({ error: 'invalid' }, { status: 400, statusText: 'Bad Request' });
    await settle();
    await fixture.whenStable();
    expect(element.querySelector('[role="alert"]')?.textContent).toContain('check the entries');
  });
});
