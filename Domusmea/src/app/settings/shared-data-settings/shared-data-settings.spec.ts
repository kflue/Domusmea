import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { PortableData, RESTORE_CONFIRMATION } from '../../../shared/shared-data';
import { AuthApi } from '../../auth/auth-api';
import { SharedDataSettings } from './shared-data-settings';

const EXPORT_URL = '/api/settings/shared-data/export';
const RESTORE_URL = '/api/settings/shared-data/restore';
const EMPTY: PortableData = {
  format: 'domusmea-shared-data',
  version: 1,
  exportedAt: '2026-11-01T10:00:00.000Z',
  items: [],
  investmentGoals: [],
  reserveContributions: [],
  journal: [],
  subscriptions: [],
  utilities: [],
  documents: [],
  maintenance: [],
  meterReadings: [],
};

async function settle() {
  await new Promise((resolve) => setTimeout(resolve));
  TestBed.tick();
}

describe('SharedDataSettings', () => {
  let http: HttpTestingController;
  let auth: { can: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    auth = { can: vi.fn(() => true) };
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthApi, useValue: auth },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    Object.assign(URL, {
      createObjectURL: vi.fn(() => 'blob:shared-data'),
      revokeObjectURL: vi.fn(),
    });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
  });

  afterEach(() => {
    http.verify();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  async function render() {
    const fixture = TestBed.createComponent(SharedDataSettings);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const type = async (id: string, value: string) => {
      const input = element.querySelector<HTMLInputElement>(`#${id}`)!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
      await fixture.whenStable();
    };
    const click = async (text: string) => {
      const button = [...element.querySelectorAll<HTMLButtonElement>('button')].find((candidate) =>
        candidate.textContent?.includes(text),
      )!;
      button.click();
      await fixture.whenStable();
    };
    const chooseFile = async () => {
      const input = element.querySelector<HTMLInputElement>('#shared-data-file')!;
      Object.defineProperty(input, 'files', {
        value: [new File([JSON.stringify(EMPTY)], 'shared.json', { type: 'application/json' })],
      });
      input.dispatchEvent(new Event('change'));
      await fixture.whenStable();
    };
    return { fixture, element, type, click, chooseFile };
  }

  it('downloads the shared-data export', async () => {
    const { fixture, element, click } = await render();
    await click('Download shared-data export');
    http.expectOne({ method: 'GET', url: EXPORT_URL }).flush(new Blob(['{}']));
    await settle();
    await fixture.whenStable();

    expect(element.textContent).toContain('The shared-data export download has started.');
    expect(URL.createObjectURL).toHaveBeenCalled();
  });

  it('requires the exact restore confirmation', async () => {
    const { element, type, click, chooseFile } = await render();
    await chooseFile();
    await type('shared-data-confirmation', 'yes');
    await click('Replace shared data and restore');

    expect(element.textContent).toContain(`Type ${RESTORE_CONFIRMATION} to confirm`);
  });

  it('restores shared data and keeps the current user signed in', async () => {
    vi.stubGlobal(
      'FileReader',
      class {
        result: string | null = null;
        onerror: (() => void) | null = null;
        onload: (() => void) | null = null;
        readAsText() {
          this.result = JSON.stringify(EMPTY);
          this.onload?.();
        }
      },
    );
    const { fixture, element, type, click, chooseFile } = await render();
    await chooseFile();
    await type('shared-data-confirmation', RESTORE_CONFIRMATION);
    await click('Replace shared data and restore');
    await settle();

    const request = http.expectOne({ method: 'POST', url: RESTORE_URL });
    expect(request.request.body).toEqual({ confirmation: RESTORE_CONFIRMATION, data: EMPTY });
    request.flush(null, { status: 204, statusText: 'No Content' });
    await settle();
    await fixture.whenStable();

    expect(element.textContent).toContain(
      'Shared data restored. User accounts and settings were kept.',
    );
  });

  it('hides restore from read-only users', async () => {
    auth.can.mockImplementation(
      (permission: string) => permission === 'settings:read' || permission === 'documents:read',
    );
    const { element } = await render();

    expect(element.textContent).toContain('Portable JSON export');
    expect(element.textContent).not.toContain('Restore shared data');
  });

  it('does not offer document exports without document read permission', async () => {
    auth.can.mockImplementation((permission: string) => permission === 'settings:read');
    const { element } = await render();

    expect(element.textContent).not.toContain('Portable JSON export');
    expect(element.textContent).not.toContain('Download shared-data export');
  });
});
