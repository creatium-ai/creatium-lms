import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { outline } from '../../../../test/outline';
import { renderInTheme } from '../../../../test/render';
import { leaveFor } from '../../../_lms/leave';
import type { Course } from '../../_learning/model';
import { PreviewCourse } from '../../_preview/PreviewCourse';
import { PreviewRoom } from '../../_preview/room';
import { CourseAward } from '../CourseAward';
import { EarnedCertificate } from '../EarnedCertificate';
import { isRenewable, whyNot } from '../renewal';

vi.mock('../../../_lms/leave', () => ({ leaveFor: vi.fn() }));
vi.mock(
  'next/navigation',
  async () => (await import('../../../../test/next-navigation')).navigationMock,
);

const FILES_GO = 'Files you added but did not hand in will be removed.';
const courseId = 'aaaabbbb-7faf-4904-8308-e9f1445c5315';
const RENEWAL = `/learner-api/me/courses/${courseId}/certificate/renewal`;
const award = {
  certificateId: '180235fc-0193-4916-b8d9-9e99f4720ee7',
  company: 'Northwind',
  recipient: 'Amelia Rose',
  course: 'Listening and feedback',
  completedOn: '2026-03-28',
  expiresOn: '2027-03-28',
  status: 'valid',
};
const begun = {
  startedAt: '2027-03-01T09:00:00.000Z',
  certificateId: award.certificateId,
  expiresOn: award.expiresOn,
};
const refusal = (code: string, paths?: string[], status = 409) =>
  Response.json({ error: { code, requestId: null, paths } }, { status });
const post = vi.fn<() => Promise<Response>>();
let held: object;

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2027-03-01T12:00:00Z'), toFake: ['Date'] });
  held = award;
  post.mockReset();
  vi.mocked(leaveFor).mockReset();
  vi.stubGlobal('fetch', async (url: string) => (url === RENEWAL ? post() : Response.json(held)));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const show = (props: { renewing?: boolean; opens?: boolean } = { opens: true }) =>
  renderInTheme(<EarnedCertificate courseId={courseId} {...props} />);
const button = (name: string) => screen.queryByRole('button', { name });

async function ask() {
  show();
  fireEvent.click(await screen.findByRole('button', { name: 'Renew' }));
  const question = await screen.findByRole('alertdialog', { name: 'Renew your certificate?' });
  return { question, yes: within(question).getByRole('button', { name: 'Renew' }) };
}

describe('when a certificate can be renewed', () => {
  it.each([
    ['2027-03-28', '2027-01-26T23:59:59Z', false],
    ['2027-03-28', '2027-01-27T00:00:00Z', true],
    ['2027-03-28', '2028-01-01T00:00:00Z', true],
    [null, '2027-03-01T00:00:00Z', false],
  ])('one that expires on %s, at %s: %s', (expiresOn, now, can) => {
    expect(isRenewable(expiresOn, new Date(now))).toBe(can);
  });

  it('says when it expires, and offers nothing while that is far away', async () => {
    held = { ...award, expiresOn: '2027-09-28' };
    show();
    expect(await screen.findByText('Expires', { exact: false })).toBeTruthy();
    expect(screen.getByText('Sep 28, 2027')).toBeTruthy();
    expect(button('Renew')).toBeNull();
  });

  it('offers nothing where the lessons do not open', async () => {
    show({ opens: false });
    await screen.findByRole('button', { name: 'Certificate' });
    expect(button('Renew')).toBeNull();
  });

  it('is offered for one that has expired, without a word of how long it is valid', async () => {
    held = { ...award, status: 'expired', expiresOn: '2027-02-01' };
    const { question } = await ask();
    expect(screen.getByText('Expired', { exact: false })).toBeTruthy();
    expect(question.textContent).toContain('The lessons start again.');
    expect(question.textContent).not.toContain('stays valid');
  });
});

describe('returning to an open course', () => {
  it('never leaves stale actions after a failed recheck and can recover', async () => {
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Certificate' }));
    (await screen.findByRole('button', { name: 'Print' })).focus();
    const get = vi.fn<typeof fetch>().mockRejectedValueOnce(new Error('Offline'));
    vi.stubGlobal('fetch', get);
    fireEvent.focus(window);
    const retry = await screen.findByRole('button', { name: 'Retry certificate' });
    expect(document.activeElement).toBe(retry);
    expect(button('Certificate')).toBeNull();
    expect(button('Renew')).toBeNull();
    get.mockResolvedValueOnce(Response.json(award));
    fireEvent.click(retry);
    const certificate = await screen.findByRole('button', { name: 'Certificate' });
    expect(document.activeElement).toBe(certificate);
  });

  it('ignores the old read when the renewal finishes before it returns', async () => {
    const view = show({ renewing: true, opens: true });
    await screen.findByText('Mar 28, 2027');
    let release = (_: Response): void => undefined;
    const pending = new Promise<Response>((resolve) => (release = resolve));
    vi.stubGlobal(
      'fetch',
      vi
        .fn<typeof fetch>()
        .mockReturnValueOnce(pending)
        .mockResolvedValueOnce(Response.json({ ...award, expiresOn: '2028-03-28' })),
    );
    fireEvent.focus(window);
    view.rerender(<EarnedCertificate courseId={courseId} opens />);
    await screen.findByText('Mar 28, 2028');
    await act(async () => release(Response.json(award)));
    expect(screen.getByText('Mar 28, 2028')).toBeTruthy();
    expect(button('Renew')).toBeNull();
  });

  it('keeps the in-flight renewal intact on return', async () => {
    let release = (_: Response): void => undefined;
    post.mockReturnValue(new Promise((resolve) => (release = resolve)));
    const { yes } = await ask();
    fireEvent.click(yes);
    held = { ...award, status: 'withdrawn' };
    await act(async () => {
      fireEvent.focus(window);
    });
    expect(screen.getByRole('alertdialog')).toBeTruthy();
    release(Response.json(begun));
    await waitFor(() => expect(leaveFor).toHaveBeenCalledOnce());
  });

  it('keeps the dialog open on expiry without letting the learner print a valid copy', async () => {
    vi.setSystemTime(new Date('2027-03-27T23:59:59.000Z'));
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Certificate' }));
    const dialog = await screen.findByRole('dialog');
    const inside = within(dialog);
    inside.getByRole('button', { name: 'Print' }).focus();
    expect(inside.getByText('Valid')).toBeTruthy();

    vi.setSystemTime(new Date('2027-03-28T00:00:00.000Z'));
    held = { ...award, status: 'expired' };
    fireEvent.focus(window);
    await inside.findByText('Expired');
    expect(dialog.contains(document.activeElement)).toBe(true);
    expect(inside.queryByRole('button', { name: 'Print' })).toBeNull();
    expect(inside.queryByRole('button', { name: 'Download PDF' })).toBeNull();
    expect(screen.getAllByText(award.recipient)).toHaveLength(1);
  });

  it('offers renewal on the first eligible UTC day without a reload', async () => {
    vi.setSystemTime(new Date('2027-01-26T23:59:59.000Z'));
    show();
    await screen.findByRole('button', { name: 'Certificate' });
    expect(button('Renew')).toBeNull();
    vi.setSystemTime(new Date('2027-01-27T00:00:00.000Z'));
    fireEvent.focus(window);
    expect(await screen.findByRole('button', { name: 'Renew' })).toBeTruthy();
  });

  it('takes away the award if the server reports it withdrawn', async () => {
    show();
    await screen.findByRole('button', { name: 'Certificate' });
    held = { ...award, status: 'withdrawn' };
    fireEvent.focus(window);
    await waitFor(() => expect(button('Certificate')).toBeNull());
    expect(button('Renew')).toBeNull();
  });
});

describe('renewing', () => {
  it('asks first, then begins once and reads the course again, also for a double click', async () => {
    post.mockImplementation(async () => Response.json(begun));
    const { question, yes } = await ask();
    expect(question.textContent).toContain('stays valid until Mar 28, 2027');
    expect(post).not.toHaveBeenCalled();
    fireEvent.click(yes);
    fireEvent.click(yes);
    await waitFor(() => expect(leaveFor).toHaveBeenCalledWith(`/courses/${courseId}`));
    expect(post).toHaveBeenCalledTimes(1);
    expect(leaveFor).toHaveBeenCalledTimes(1);
  });

  it('says that files go which were not handed in, also those added since the page opened', async () => {
    show();
    const renew = await screen.findByRole('button', { name: 'Renew' });
    held = { ...award, filesNotHandedIn: true };
    fireEvent.click(renew);
    const question = await screen.findByRole('alertdialog');
    expect(question.textContent).toContain(FILES_GO);
  });

  it('says nothing of files where none wait', async () => {
    expect((await ask()).question.textContent).not.toContain('Files');
  });

  it('reads the course again when a look has drawn this part anew meanwhile', async () => {
    let answer = (_: Response): void => undefined;
    post.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    fireEvent.click((await ask()).yes);
    cleanup();
    answer(Response.json(begun));
    await waitFor(() => expect(leaveFor).toHaveBeenCalledTimes(1));
  });

  it('is not there for an author who looks at the course', async () => {
    const course = { id: courseId, finishedOn: '2027-02-01', renewing: null } as unknown as Course;
    const award = <CourseAward course={course} />;
    const own = renderInTheme(award);
    expect(await screen.findByRole('button', { name: 'Renew' })).toBeTruthy();
    own.unmount();
    const Screen = () => award;
    renderInTheme(
      <PreviewRoom>
        <PreviewCourse outline={outline()} about={null} screen={Screen} />
      </PreviewRoom>,
    );
    expect(await screen.findByText(/Nothing is saved/)).toBeTruthy();
    expect(screen.queryAllByRole('button')).toEqual([]);
  });

  it('is no error when another tab began it', async () => {
    post.mockResolvedValueOnce(refusal('conflict', ['renewal.running']));
    fireEvent.click((await ask()).yes);
    await waitFor(() => expect(leaveFor).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('says why it cannot be, and can be asked again', async () => {
    post
      .mockResolvedValueOnce(refusal('conflict', ['renewal.certificates_off']))
      .mockResolvedValueOnce(Response.json(begun));
    const { yes } = await ask();
    fireEvent.click(yes);
    expect((await screen.findByRole('alert')).textContent).toMatch(/does not give certificates/);
    expect(leaveFor).not.toHaveBeenCalled();
    fireEvent.click(yes);
    await waitFor(() => expect(leaveFor).toHaveBeenCalledTimes(1));
  });

  it.each([
    ['access_ended', 'Your access to this course has ended.'],
    ['course_not_published', 'This course is not open right now.'],
    ['offline', 'Could not start the renewal. Try again.'],
  ])('has words for %s', (code, words) => {
    expect(whyNot({ code, status: 409, requestId: null })).toBe(words);
  });

  it('keeps the certificate in reach, and takes the new one once it is finished', async () => {
    const view = show({ renewing: true, opens: true });
    expect(screen.getByText('Renewing your certificate')).toBeTruthy();
    await screen.findByText('Mar 28, 2027');
    expect(button('Certificate')).toBeTruthy();
    expect(button('Renew')).toBeNull();
    held = { ...award, completedOn: '2027-03-01', expiresOn: '2028-03-28' };
    view.rerender(<EarnedCertificate courseId={courseId} opens />);
    expect(await screen.findByText('Mar 28, 2028')).toBeTruthy();
    expect(screen.queryByText('Renewing your certificate')).toBeNull();
  });
});
