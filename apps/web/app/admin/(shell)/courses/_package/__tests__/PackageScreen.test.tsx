import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { anAddedPackage, COURSE_ID } from '../../../../../../test/courses';
import { renderInTheme } from '../../../../../../test/render';
import { lookAt } from '../look';
import { PACKAGE_COPY as C } from '../package-copy';
import { PackageScreen, type PackageScreenProps } from '../PackageScreen';
import { sendPackage, type SendEnd } from '../send';

const router = { push: vi.fn(), refresh: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/' }));
vi.mock('../look', () => ({ lookAt: vi.fn() }));
vi.mock('../send', () => ({ sendPackage: vi.fn() }));

const COURSE: PackageScreenProps['course'] = {
  id: COURSE_ID,
  title: 'Data safety',
  published: false,
  has: 'nothing',
};
const show = (changes: Partial<PackageScreenProps['course']> = {}) =>
  renderInTheme(<PackageScreen course={{ ...COURSE, ...changes }} />);
const MINUTE_MS = 60_000;
const button = (name: string) => screen.getByRole('button', { name });

/** Sending that waits for the test: `sent` moves it on, `end` answers. */
function sending() {
  const hold: { sent: (bytes: number) => void; end: (end: SendEnd) => void; signal?: AbortSignal } =
    { sent: () => undefined, end: () => undefined };
  vi.mocked(sendPackage).mockImplementation((_what, onSent, signal) => {
    Object.assign(hold, { sent: onSent, signal });
    return new Promise((resolve) => {
      hold.end = resolve;
    });
  });
  return {
    signal: () => hold.signal,
    sent: (bytes: number) => act(() => hold.sent(bytes)),
    end: (end: SendEnd) =>
      act(async () => {
        hold.end(end);
      }),
  };
}

function choose(container: HTMLElement): void {
  const file = new File(['x'.repeat(100)], 'safety.zip', { type: 'application/zip' });
  const picker = container.querySelector('input[type="file"]') as HTMLInputElement;
  fireEvent.change(picker, { target: { files: [file] } });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(lookAt).mockResolvedValue({ ok: true, kind: 'scorm' });
});
afterEach(cleanup);

describe('uploading a package', () => {
  it.each(['scorm', 'cmi5'] as const)(
    'requires review after publication during a %s upload',
    async (kind) => {
      vi.mocked(lookAt).mockResolvedValue({ ok: true, kind });
      const upload = sending();
      const { container } = show({ has: kind });
      choose(container);
      await screen.findByRole('progressbar');
      await upload.end({ ok: false, code: 'conflict', problems: ['wasPublished'] });
      expect(screen.getByRole('link', { name: 'Review course' }).getAttribute('href')).toBe(
        `/admin/courses/${COURSE_ID}`,
      );
      expect(container.querySelector('input[type="file"]')).toBeNull();
      expect(router.refresh).toHaveBeenCalledOnce();
      expect(sendPackage).toHaveBeenCalledOnce();
      expect(vi.mocked(sendPackage).mock.calls[0]![0].wasPublished).toBe(false);
      cleanup();
      const live = show({ has: kind, published: true });
      expect(sendPackage).toHaveBeenCalledOnce();
      choose(live.container);
      await screen.findByRole('progressbar');
      expect(vi.mocked(sendPackage).mock.calls[1]![0].wasPublished).toBe(true);
    },
  );

  it('shows how far it is, that it is being checked, and what was added', async () => {
    const upload = sending();
    const { container } = show();
    choose(container);
    const bar = await screen.findByRole('progressbar', { name: 'safety.zip' });
    upload.sent(40);
    expect(bar.getAttribute('aria-valuenow')).toBe('40');
    expect(screen.getByRole('status').textContent).toBe('40% sent');
    button(C.cancel).focus();
    upload.sent(100);
    expect(screen.getByRole('heading', { name: C.checkingTitle })).toBeTruthy();
    expect(document.activeElement?.textContent).toBe('safety.zip');
    expect(screen.queryByRole('button', { name: C.cancel })).toBeNull();
    expect(router.refresh).not.toHaveBeenCalled();
    await upload.end({ ok: true, added: anAddedPackage({ version: 2 }) });
    expect(router.refresh).toHaveBeenCalledTimes(1);
    expect(document.activeElement?.textContent).toBe(C.doneTitle);
    expect(screen.getByText('Data safety basics')).toBeTruthy();
    expect(screen.getByText('SCORM 2004, 12 files, 3 MB unpacked')).toBeTruthy();
    expect(screen.getByText(/^Version 2 of the package/)).toBeTruthy();
    const back = screen.getByRole('link', { name: C.toCourse });
    expect(back.getAttribute('href')).toBe(`/admin/courses/${COURSE_ID}`);
  });

  it('says what is worth knowing, and keeps codes behind the technical details', async () => {
    const upload = sending();
    const { container } = show();
    choose(container);
    await screen.findByRole('progressbar');
    const warnings = ['launch-on-web', 'rollup-rules-not-enforced', 'missing-title'];
    await upload.end({ ok: true, added: anAddedPackage({ warnings }) });
    expect(screen.getByText(/Part of it is on the web/)).toBeTruthy();
    expect(screen.getByText(C.rules)).toBeTruthy();
    expect(screen.getByText('missing-title').closest('details')?.open).toBe(false);
  });

  it.each(['scorm', 'cmi5'] as const)(
    'explains a %s upload refused by the company storage limit',
    async (kind) => {
      vi.mocked(lookAt).mockResolvedValue({ ok: true, kind });
      const upload = sending();
      const { container } = show();
      choose(container);
      await screen.findByRole('progressbar');
      await upload.end({ ok: false, code: 'company_storage_limit', problems: [], limit: 62 });
      expect(screen.getByText(/62 MB.*ask the person who runs/i)).toBeTruthy();
      expect(screen.getByRole('link', { name: 'See deleted courses' }).getAttribute('href')).toBe(
        '/admin/courses/deleted',
      );
      expect(screen.getByRole('button', { name: C.choose })).toBeTruthy();
    },
  );

  it('says why a package was refused, moves focus there, and lets another be chosen', async () => {
    const upload = sending();
    const { container } = show();
    choose(container);
    await screen.findByRole('progressbar');
    const problems = ['multi_sco_unsupported', 'unsafe_path'];
    await upload.end({ ok: false, code: 'package_refused', problems });
    expect(document.activeElement?.textContent).toBe('safety.zip was not added');
    expect(screen.getByText(/more than one lesson/)).toBeTruthy();
    expect(screen.getByText(/name this LMS cannot store/)).toBeTruthy();
    choose(container);
    await screen.findByRole('progressbar');
    expect(screen.queryByText('safety.zip was not added')).toBeNull();
  });

  it('forgets why the last file was refused once a file that is no zip is chosen', async () => {
    const upload = sending();
    const { container } = show();
    choose(container);
    await screen.findByRole('progressbar');
    await upload.end({ ok: false, code: 'company_storage_limit', problems: [], limit: 62 });
    expect(screen.getByText(C.refused('safety.zip'))).toBeTruthy();
    const picker = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(picker, { target: { files: [new File(['x'], 'notes.pdf')] } });
    expect(screen.getByText(C.notZip('notes.pdf'))).toBeTruthy();
    expect(screen.queryByText(C.refused('safety.zip'))).toBeNull();
  });

  it("asks before the browser's Back leaves, and goes there when told to", async () => {
    const navigation = new EventTarget();
    vi.stubGlobal('navigation', navigation);
    sending();
    const { container } = show();
    choose(container);
    await screen.findByRole('progressbar');
    // The page listens from its effects on.
    await act(async () => undefined);
    const back = Object.assign(new Event('navigate', { cancelable: true }), {
      navigationType: 'traverse',
      destination: { url: `http://localhost/admin/courses/${COURSE_ID}?changed=1` },
    });
    act(() => void navigation.dispatchEvent(back));
    expect(back.defaultPrevented).toBe(true);
    expect(screen.getByText(C.leaving.sending.title)).toBeTruthy();
    fireEvent.click(button(C.leave));
    expect(router.push).toHaveBeenCalledWith(`/admin/courses/${COURSE_ID}?changed=1`);
    vi.unstubAllGlobals();
  });

  it('stops sending on Cancel, and says so', async () => {
    const upload = sending();
    const { container } = show();
    choose(container);
    await screen.findByRole('progressbar');
    fireEvent.click(button(C.cancel));
    expect(upload.signal()?.aborted).toBe(true);
    expect(screen.getByRole('status').textContent).toBe(C.cancelled);
    expect(document.activeElement).not.toBe(document.body);
    expect(document.activeElement?.contains(button(C.choose))).toBe(true);
  });

  it('says that nothing moves any more, and sends the file again when told to', async () => {
    const upload = sending();
    const { container } = show();
    choose(container);
    const bar = await screen.findByRole('progressbar');
    vi.useFakeTimers();
    upload.sent(40);
    act(() => void vi.advanceTimersByTime(MINUTE_MS));
    vi.useRealTimers();
    expect(screen.getByRole('status').textContent).toBe(C.stalled);
    expect(bar.dataset.still).toBe('true');
    expect(screen.queryByText(C.stayHere)).toBeNull();
    expect(button(C.cancel)).toBeTruthy();
    const first = upload.signal();
    expect(first?.aborted).toBe(false);
    button(C.retry).focus();
    fireEvent.click(button(C.retry));
    expect(first?.aborted).toBe(true);
    await waitFor(() => expect(sendPackage).toHaveBeenCalledTimes(2));
    const files = vi.mocked(sendPackage).mock.calls.map(([{ file }]) => file);
    expect(files[1]).toBe(files[0]);
    expect(await screen.findByText(C.stayHere)).toBeTruthy();
    expect(document.activeElement?.textContent).toBe('safety.zip');
  });

  it('takes it back when the file moves again, and keeps focus on the page', async () => {
    const upload = sending();
    const { container } = show();
    choose(container);
    await screen.findByRole('progressbar');
    vi.useFakeTimers();
    upload.sent(40);
    act(() => void vi.advanceTimersByTime(MINUTE_MS));
    vi.useRealTimers();
    button(C.retry).focus();
    upload.sent(60);
    expect(screen.queryByRole('button', { name: C.retry })).toBeNull();
    expect(screen.getByRole('status').textContent).toBe('60% sent');
    expect(document.activeElement?.textContent).toBe('safety.zip');
  });

  it('asks before a link leaves the page while sending', async () => {
    sending();
    const { container } = show();
    choose(container);
    await screen.findByRole('progressbar');
    fireEvent.click(screen.getByRole('link', { name: 'Courses' }));
    expect(router.push).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole('button', { name: C.leave }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/admin/courses'));
  });

  it('holds a link back from the very moment the progress shows', async () => {
    sending();
    const { container } = show();
    const link = screen.getByRole('link', { name: 'Courses' });
    new MutationObserver((_changes, observer) => {
      if (screen.queryByRole('progressbar')) {
        observer.disconnect();
        link.click();
      }
    }).observe(container, { childList: true, subtree: true });
    choose(container);
    expect(await screen.findByText(C.leaving.sending.title)).toBeTruthy();
  });

  it('asks in other words once everything is sent, and no more once the answer is here', async () => {
    const upload = sending();
    const { container } = show();
    choose(container);
    await screen.findByRole('progressbar');
    upload.sent(100);
    fireEvent.click(screen.getByRole('link', { name: 'Courses' }));
    expect(await screen.findByText(C.leaving.checking.title)).toBeTruthy();
    expect(router.push).not.toHaveBeenCalled();
    await upload.end({ ok: true, added: anAddedPackage() });
    expect(screen.queryByText(C.leaving.checking.title)).toBeNull();
  });

  it('says in plain words that a file of another type is not a zip', () => {
    const { container } = show();
    const picker = container.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(['x'], 'notes.pdf', { type: 'application/pdf' });
    fireEvent.change(picker, { target: { files: [file] } });
    expect(screen.getByText(C.notZip('notes.pdf'))).toBeTruthy();
    expect(lookAt).not.toHaveBeenCalled();
  });
});

describe('what the page says before an upload', () => {
  it.each([
    ['link', C.overLink],
    ['video', C.overVideo],
    ['other', C.overOther],
  ] as const)('warns that a package takes the place of a %s', (has, text) => {
    show({ has });
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(C.upload);
    expect(screen.getByText(text)).toBeTruthy();
  });

  it.each(['scorm', 'cmi5'] as const)('says who gets the new one when it replaces %s', (has) => {
    show({ has, published: true });
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(C.replace);
    expect(screen.getByText(C.replaceLead, { exact: false })).toBeTruthy();
    expect(screen.getByText(C.published, { exact: false })).toBeTruthy();
  });
});
