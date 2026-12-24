import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RESTORE_CONFIRMATION } from '../../../shared/backup';
import { AuthApi } from '../../auth/auth-api';
import { BackupSettings } from './backup-settings';

const DOWNLOAD_URL = '/api/settings/backup/download';
const RESTORE_URL = '/api/settings/backup/restore';
const EXPORT_URL = '/api/settings/backup/export';

async function settle() {
  await new Promise((resolve) => setTimeout(resolve));
  TestBed.tick();
}

describe('BackupSettings', () => {
  let http: HttpTestingController;
  let auth: { can: ReturnType<typeof vi.fn>; sessionEnded: ReturnType<typeof vi.fn> };
  let navigateByUrl: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    auth = { can: vi.fn(() => true), sessionEnded: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: AuthApi, useValue: auth },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    navigateByUrl = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    Object.assign(URL, {
      createObjectURL: vi.fn(() => 'blob:domusmea-test'),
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
    const fixture = TestBed.createComponent(BackupSettings);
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
    const chooseFile = async (file: File) => {
      const input = element.querySelector<HTMLInputElement>('#backup-file')!;
      Object.defineProperty(input, 'files', { value: [file] });
      input.dispatchEvent(new Event('change'));
      await fixture.whenStable();
    };
    return { fixture, element, type, click, chooseFile };
  }

  it('validates the download passphrase without calling the API', async () => {
    const { element, type, click } = await render();
    await type('backup-passphrase', 'short');
    await click('Download encrypted backup');

    expect(element.textContent).toContain('Use a passphrase between 12 and 256 characters.');
  });

  it('downloads an encrypted backup', async () => {
    const { fixture, element, type, click } = await render();
    await type('backup-passphrase', 'a long backup passphrase');
    await click('Download encrypted backup');

    const request = http.expectOne({ method: 'POST', url: DOWNLOAD_URL });
    expect(request.request.body).toEqual({ passphrase: 'a long backup passphrase' });
    request.flush(new Blob(['encrypted']), {
      headers: { 'content-disposition': 'attachment; filename="domusmea-test.dmbackup"' },
    });
    await settle();
    await fixture.whenStable();

    expect(element.textContent).toContain('The encrypted backup download has started.');
    expect(URL.createObjectURL).toHaveBeenCalled();
  });

  it('downloads the portable JSON export', async () => {
    const { fixture, element, click } = await render();
    await click('Download JSON export');

    http.expectOne({ method: 'GET', url: EXPORT_URL }).flush(new Blob(['{}']));
    await settle();
    await fixture.whenStable();
    expect(element.textContent).toContain('The JSON export download has started.');
  });

  it('requires the exact restore confirmation', async () => {
    const { element, type, click, chooseFile } = await render();
    await chooseFile(new File(['backup'], 'backup.dmbackup'));
    await type('restore-passphrase', 'a long backup passphrase');
    await type('restore-confirmation', 'yes');
    await click('Replace all data and restore');

    expect(element.textContent).toContain(`Type ${RESTORE_CONFIRMATION} to confirm`);
  });

  it('restores and returns to the login page', async () => {
    vi.stubGlobal(
      'FileReader',
      class {
        result: string | null = null;
        onerror: (() => void) | null = null;
        onload: (() => void) | null = null;
        readAsDataURL() {
          this.result = 'data:application/octet-stream;base64,QUJD';
          this.onload?.();
        }
      },
    );
    const { fixture, type, click, chooseFile } = await render();
    await chooseFile(new File(['backup'], 'backup.dmbackup'));
    await type('restore-passphrase', 'a long backup passphrase');
    await type('restore-confirmation', RESTORE_CONFIRMATION);
    await click('Replace all data and restore');
    await settle();

    const request = http.expectOne({ method: 'POST', url: RESTORE_URL });
    expect(request.request.body).toEqual({
      passphrase: 'a long backup passphrase',
      confirmation: RESTORE_CONFIRMATION,
      data: 'QUJD',
    });
    request.flush(null, { status: 204, statusText: 'No Content' });
    await settle();
    await fixture.whenStable();

    expect(auth.sessionEnded).toHaveBeenCalled();
    expect(navigateByUrl).toHaveBeenCalledWith('/login?restored=true');
  });

  it('hides write actions from read-only users', async () => {
    auth.can.mockImplementation((permission: string) => permission === 'settings:read');
    const { element } = await render();

    expect(element.textContent).toContain('Portable JSON export');
    expect(element.textContent).not.toContain('Encrypted backup');
    expect(element.textContent).not.toContain('Restore a backup');
  });
});
