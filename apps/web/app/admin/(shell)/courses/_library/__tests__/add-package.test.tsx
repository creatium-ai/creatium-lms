import { File as NodeFile } from 'node:buffer';
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetNavigation, navigation } from '../../../../../../test/next-navigation';
import { renderInTheme } from '../../../../../../test/render';
import { pageLms } from '../../../../../_lms/page-lms';
import { lookAt } from '../../_package/look';
import { PackagesStatus } from '../../_package/PackagesStatus';
import { putFile, type PutEnd } from '../../_upload/put-file';
import { LibraryScreen } from '../LibraryScreen';

vi.mock('../../../../../_lms/page-lms', () => ({ pageLms: vi.fn() }));
vi.mock('../../_package/look', () => ({ lookAt: vi.fn() }));
vi.mock('../../_upload/put-file', () => ({ putFile: vi.fn() }));
vi.mock('../../../../../_api/library', () => ({ fetchLibrary: vi.fn() }));
vi.mock('../actions', () => ({ addItemAction: vi.fn() }));
vi.mock('../change/actions', () => ({ changeItemAction: vi.fn(), archiveItemAction: vi.fn() }));
vi.mock('../../_cover/defaults', () => ({ DEFAULT_PICTURES: [] }));
vi.mock(
  'next/navigation',
  async () => (await import('../../../../../../test/next-navigation')).navigationMock,
);

const TILE = /^SCORM, cmi5 or H5P/;
const STATE = { q: null, type: null, after: null, all: false, archived: false };
const ADDED: PutEnd = {
  kind: 'answered',
  good: true,
  status: 201,
  json: {
    kind: 'scorm',
    id: crypto.randomUUID(),
    title: 'Safety training',
    createdAt: '2026-12-29T15:30:00.000Z',
    archivedAt: null,
  },
};
const refusedWith = (status: number, code: string, details: { path: string }[] = []): PutEnd => ({
  kind: 'answered',
  good: false,
  status,
  json: { error: { code, message: 'not for the page', requestId: null, details } },
});

async function openChooser(library: boolean) {
  const view = { kind: 'rows', state: STATE, rows: [], next: null, recovered: false, total: 0 };
  renderInTheme(
    <PackagesStatus takesPackages library={library}>
      <LibraryScreen view={view as never} refusedSearch={false} />
    </PackagesStatus>,
  );
  await userEvent.click(screen.getAllByRole('button', { name: 'Add to library' })[0]!);
}

const dialog = () => within(screen.getByRole('dialog', { name: 'Add a package' }));
const zip = () => new File(['zip data'], 'training.zip', { lastModified: 123 });
async function openPackage() {
  await openChooser(true);
  await userEvent.click(screen.getByRole('button', { name: TILE }));
}
const choose = () =>
  userEvent.upload(document.querySelector<HTMLInputElement>('input[type="file"]')!, zip());
const press = (name: string) => userEvent.click(dialog().getByRole('button', { name }));
const keyOf = (index: number) =>
  new URL(
    vi.mocked(putFile).mock.calls[index]![0].url,
    'https://lms.example.test',
  ).searchParams.get('key');

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal('File', NodeFile);
  resetNavigation('/admin/courses/library');
  vi.mocked(pageLms).mockReturnValue('pine');
  vi.mocked(lookAt).mockResolvedValue({ ok: true, kind: 'scorm' });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('the way to add a package', () => {
  it('is there once the server keeps packages in the library', async () => {
    await openChooser(true);
    expect(screen.getByRole('button', { name: TILE })).toBeTruthy();
    // It would make a course of the package instead, next to the way into the library.
    expect(screen.queryByRole('button', { name: 'Upload a package' })).toBeNull();
  });

  it('is left out by a server that does not', async () => {
    await openChooser(false);
    expect(screen.queryByRole('button', { name: TILE })).toBeNull();
    expect(screen.getByRole('button', { name: 'Upload a package' })).toBeTruthy();
  });
});

describe('a package for the library', () => {
  it('is sent once it is chosen, and then named over the list', async () => {
    vi.mocked(putFile).mockResolvedValue(ADDED);
    await openPackage();
    await choose();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByText('Safety training is in the library.')).toBeTruthy();
    expect(navigation.refresh).toHaveBeenCalled();
    expect(putFile).toHaveBeenCalledOnce();
  });

  it('says why it was refused, and takes another file', async () => {
    vi.mocked(putFile).mockResolvedValue(
      refusedWith(422, 'package_refused', [{ path: 'no_manifest' }]),
    );
    await openPackage();
    await choose();
    const title = await dialog().findByText('training.zip was not added');
    expect(document.activeElement).toBe(title);
    expect(dialog().getByRole('button', { name: 'Choose a file' })).toBeTruthy();
  });

  it('sends a file with no answer again under the same key', async () => {
    vi.mocked(putFile).mockResolvedValueOnce({ kind: 'lost' }).mockResolvedValueOnce(ADDED);
    await openPackage();
    await choose();
    await dialog().findByText('We couldn’t confirm the upload');
    expect(dialog().queryByText('training.zip was not added')).toBeNull();
    await press('Try again');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(keyOf(1)).toBe(keyOf(0));
  });

  it('never says that nothing was added when an earlier try may have worked', async () => {
    vi.mocked(putFile)
      .mockResolvedValueOnce({ kind: 'lost' })
      .mockResolvedValueOnce(refusedWith(403, 'forbidden'));
    await openPackage();
    await choose();
    await dialog().findByText('We couldn’t confirm the upload');
    await press('Try again');
    await dialog().findByText(/The earlier upload may have finished/);
    expect(dialog().queryByText('training.zip was not added')).toBeNull();
  });

  it('goes under the same key when the same file is chosen as "another" one', async () => {
    vi.mocked(putFile).mockResolvedValueOnce({ kind: 'lost' }).mockResolvedValueOnce(ADDED);
    await openPackage();
    await choose();
    await dialog().findByText('We couldn’t confirm the upload');
    await press('Choose another file');
    await choose();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(keyOf(1)).toBe(keyOf(0));
  });

  it('can be given up for another file', async () => {
    vi.mocked(putFile).mockResolvedValue({ kind: 'lost' });
    await openPackage();
    await choose();
    await dialog().findByText('We couldn’t confirm the upload');
    await press('Choose another file');
    expect(dialog().getByRole('button', { name: 'Choose a file' })).toBeTruthy();
  });
});

describe('an upload that stands still', () => {
  afterEach(() => vi.useRealTimers());

  it('starts again under the same key with "Try again"', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let first: AbortSignal | undefined;
    vi.mocked(putFile)
      .mockImplementationOnce((_request, onSent, given) => {
        first = given;
        act(() => onSent(3));
        return new Promise(() => undefined);
      })
      .mockResolvedValueOnce(ADDED);
    await openPackage();
    await choose();
    await act(() => vi.advanceTimersByTimeAsync(5 * 60_000));
    expect(dialog().getAllByText(/The upload has stopped moving/)).toBeTruthy();
    await press('Try again');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(first?.aborted).toBe(true);
    expect(putFile).toHaveBeenCalledTimes(2);
    expect(keyOf(1)).toBe(keyOf(0));
  });
});

describe('a window that is opened again', () => {
  const again = async () => {
    await userEvent.click(screen.getAllByRole('button', { name: 'Add to library' })[0]!);
    await userEvent.click(screen.getByRole('button', { name: TILE }));
  };

  it('sends the same file under its old key after a lost answer', async () => {
    vi.mocked(putFile).mockResolvedValueOnce({ kind: 'lost' }).mockResolvedValueOnce(ADDED);
    await openPackage();
    await choose();
    await dialog().findByText('We couldn’t confirm the upload');
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await again();
    await choose();
    expect(await screen.findByText('Safety training is in the library.')).toBeTruthy();
    expect(keyOf(1)).toBe(keyOf(0));
  });

  it('starts empty, and sends a file that was added before as a new one', async () => {
    vi.mocked(putFile).mockResolvedValue(ADDED);
    await openPackage();
    await choose();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await again();
    expect(dialog().getByRole('button', { name: 'Choose a file' })).toBeTruthy();
    await choose();
    await waitFor(() => expect(putFile).toHaveBeenCalledTimes(2));
    expect(keyOf(1)).not.toBe(keyOf(0));
  });

  it('keeps no key for another company', async () => {
    vi.mocked(putFile).mockResolvedValueOnce({ kind: 'lost' }).mockResolvedValueOnce(ADDED);
    await openPackage();
    await choose();
    await dialog().findByText('We couldn’t confirm the upload');
    await userEvent.keyboard('{Escape}');
    vi.mocked(pageLms).mockReturnValue('oak');
    await again();
    await choose();
    await waitFor(() => expect(putFile).toHaveBeenCalledTimes(2));
    expect(keyOf(1)).not.toBe(keyOf(0));
  });
});

describe('closing while the package is on its way', () => {
  it('does not promise that nothing is kept on a second try', async () => {
    vi.mocked(putFile)
      .mockResolvedValueOnce({ kind: 'lost' })
      .mockImplementationOnce((_request, onSent) => {
        act(() => onSent(3));
        return new Promise(() => undefined);
      });
    await openPackage();
    await choose();
    await dialog().findByText('We couldn’t confirm the upload');
    await press('Try again');
    await userEvent.keyboard('{Escape}');
    const question = await screen.findByRole('alertdialog', { name: 'Stop sending the package?' });
    expect(question.textContent).toContain('may be in the library already');
    expect(question.textContent).not.toContain('Nothing of it is kept');
  });

  it('is asked first, and stops the upload', async () => {
    let signal: AbortSignal | undefined;
    vi.mocked(putFile).mockImplementation((_request, onSent, given) => {
      signal = given;
      act(() => onSent(3));
      return new Promise(() => undefined);
    });
    await openPackage();
    await choose();
    await userEvent.keyboard('{Escape}');
    const question = within(
      await screen.findByRole('alertdialog', { name: 'Stop sending the package?' }),
    );
    expect(signal?.aborted).toBe(false);
    await userEvent.click(question.getByRole('button', { name: 'Close anyway' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(signal?.aborted).toBe(true);
    // Its last bytes may have arrived, so the same file still has its key.
    await userEvent.click(screen.getAllByRole('button', { name: 'Add to library' })[0]!);
    await userEvent.click(screen.getByRole('button', { name: TILE }));
    await choose();
    await waitFor(() => expect(putFile).toHaveBeenCalledTimes(2));
    expect(keyOf(1)).toBe(keyOf(0));
  });
});
