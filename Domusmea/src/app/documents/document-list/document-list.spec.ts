import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { DocumentList, DocumentSummary } from '../../../shared/documents';
import { AuthApi } from '../../auth/auth-api';
import { DocumentListPage } from './document-list';

const DOCUMENT: DocumentSummary = {
  id: 1,
  name: 'Manual.pdf',
  mediaType: 'application/pdf',
  sizeBytes: 1024 * 1024,
  itemId: 1,
  journalEntryId: 1,
  itemName: 'Heat pump',
  journalTitle: 'Service',
  createdAt: '2026-11-01T10:00:00.000Z',
  updatedAt: '2026-11-01T10:00:00.000Z',
};

const LIST: DocumentList = {
  documents: [DOCUMENT],
  items: [{ id: 1, name: 'Heat pump' }],
  journal: [{ id: 1, title: 'Service', date: '2026-01-01' }],
};

async function settle() {
  await new Promise((resolve) => setTimeout(resolve));
  TestBed.tick();
}

describe('DocumentListPage', () => {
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
    Object.assign(URL, {
      createObjectURL: vi.fn(() => 'blob:document'),
      revokeObjectURL: vi.fn(),
    });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
  });

  afterEach(() => {
    http.verify();
    vi.restoreAllMocks();
    document.body.innerHTML = '';
  });

  async function render(response: DocumentList = LIST) {
    const fixture = TestBed.createComponent(DocumentListPage);
    document.body.appendChild(fixture.nativeElement);
    TestBed.tick();
    http.expectOne('/api/documents').flush(response);
    await fixture.whenStable();
    return fixture;
  }

  it('shows document metadata and links and filters by the search text', async () => {
    const fixture = await render({
      ...LIST,
      documents: [
        DOCUMENT,
        {
          ...DOCUMENT,
          id: 2,
          name: 'Photo.png',
          mediaType: 'image/png',
          itemId: null,
          itemName: null,
          journalEntryId: null,
          journalTitle: null,
        },
      ],
    });
    const element = fixture.nativeElement as HTMLElement;
    expect(element.textContent).toContain('Manual.pdf');
    expect(element.textContent).toContain('Heat pump');
    expect(element.textContent).toContain('Service');
    expect(element.textContent).toContain('1.0 MB');
    expect(element.textContent).toContain('01.11.2026');

    const search = element.querySelector<HTMLInputElement>('#document-search')!;
    search.value = 'photo';
    search.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(element.querySelector('tbody')?.textContent).toContain('Photo.png');
    expect(element.querySelector('tbody')?.textContent).not.toContain('Manual.pdf');

    search.value = 'no match';
    search.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(element.textContent).toContain('No documents match your search.');
  });

  it('uploads a file with its selected links and reloads the list', async () => {
    const fixture = await render({ ...LIST, documents: [] });
    const element = fixture.nativeElement as HTMLElement;
    const file = new File([new Uint8Array([37, 80, 68, 70])], 'Manual ä.pdf', {
      type: 'application/pdf',
    });
    const input = element.querySelector<HTMLInputElement>('#document-file')!;
    Object.defineProperty(input, 'files', { value: [file] });
    input.dispatchEvent(new Event('change'));
    const item = element.querySelector<HTMLSelectElement>('#document-item')!;
    item.value = '1';
    item.dispatchEvent(new Event('change'));
    const journal = element.querySelector<HTMLSelectElement>('#document-journal')!;
    journal.value = '1';
    journal.dispatchEvent(new Event('change'));
    await fixture.whenStable();

    element.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
    await settle();
    const request = http.expectOne((candidate) => candidate.method === 'POST');
    expect(request.request.url).toBe('/api/documents');
    expect(request.request.params.get('itemId')).toBe('1');
    expect(request.request.params.get('journalEntryId')).toBe('1');
    expect(request.request.headers.get('X-Document-Name')).toBe(encodeURIComponent(file.name));
    expect(request.request.headers.get('Content-Type')).toBe('application/pdf');
    expect(request.request.body).toBe(file);
    request.flush(DOCUMENT);
    await settle();
    http.expectOne('/api/documents').flush(LIST);
    await fixture.whenStable();

    expect(element.textContent).toContain('“Manual.pdf” was uploaded.');
  });

  it('downloads the original file', async () => {
    const fixture = await render();
    const element = fixture.nativeElement as HTMLElement;
    const button = [...element.querySelectorAll<HTMLButtonElement>('button')].find((candidate) =>
      candidate.textContent?.includes('Download'),
    )!;

    button.click();
    await settle();
    http
      .expectOne({ method: 'GET', url: '/api/documents/1/content' })
      .flush(new Blob(['pdf'], { type: 'application/pdf' }));
    await settle();
    await fixture.whenStable();

    expect(URL.createObjectURL).toHaveBeenCalled();
    expect(element.textContent).toContain('The download of “Manual.pdf” has started.');
  });

  it('confirms deletion and keeps focus on the heading', async () => {
    const fixture = await render();
    const element = fixture.nativeElement as HTMLElement;
    const button = (label: string) =>
      element.querySelector<HTMLButtonElement>(`[aria-label="${label}"]`);

    button('Delete Manual.pdf')!.click();
    await fixture.whenStable();
    button('Confirm: delete Manual.pdf')!.click();
    await settle();
    http.expectOne({ method: 'DELETE', url: '/api/documents/1' }).flush(null);
    await settle();
    http.expectOne('/api/documents').flush({ ...LIST, documents: [] });
    await fixture.whenStable();

    expect(document.activeElement).toBe(element.querySelector('#documents-heading'));
  });

  it('hides upload and delete controls from read-only users', async () => {
    auth.can.mockImplementation((permission: string) => permission === 'documents:read');
    const fixture = await render();
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('#document-file')).toBeNull();
    expect(element.querySelector('[aria-label="Delete Manual.pdf"]')).toBeNull();
    expect(element.textContent).toContain('Download');
  });
});
