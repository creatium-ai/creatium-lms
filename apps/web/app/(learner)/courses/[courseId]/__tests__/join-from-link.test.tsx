import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COURSE_ID } from '../../../../../test/learning';
import { personWith } from '../../../../../test/me';
import { resetRequest } from '../../../../../test/next-headers';
import { navigation, resetNavigation } from '../../../../../test/next-navigation';
import { renderInTheme } from '../../../../../test/render';
import { LanguageProvider } from '../../../../_language/LanguageProvider';
import { enrollInCourse, fetchOffer, joinCourseByCode } from '../../../../_api/course-catalog';
import { readMyCourse, readMyOutline } from '../../../../_api/learning';
import { loadMe } from '../../../../_api/me';
import CoursePage from '../(course)/page';
import ItemPage from '../items/[itemId]/page';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../test/next-navigation')).navigationMock,
);
vi.mock('next/headers', async () => (await import('../../../../../test/next-headers')).headersMock);
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('../../../../_api/me', () => ({ loadMe: vi.fn() }));
vi.mock('../../../_announcements/latest', () => ({ latestNews: async () => null }));
vi.mock('../../../../_api/learning', () => ({
  readMyCourse: vi.fn(),
  readMyOutline: vi.fn(),
  launchCourse: vi.fn(),
}));
vi.mock('../../../../_api/course-catalog', () => ({
  fetchOffer: vi.fn(),
  enrollInCourse: vi.fn(),
  joinCourseByCode: vi.fn(),
  takeBackRequest: vi.fn(),
}));

type Offered = Awaited<ReturnType<typeof fetchOffer>>;
type Listed = Extract<Offered, { ok: true }>['data']['items'][number];

const TITLE = 'Handling price objections';
const CLOSED = 'Ask the person who runs your courses if you should be.';
const refused = {
  ok: false as const,
  failure: { code: 'not_enrolled' as const, status: 403, requestId: null },
};
const offered = (way: Partial<Listed> | null, hasCodes = false): Offered => ({
  ok: true,
  data: {
    items: way
      ? [
          {
            id: COURSE_ID,
            title: TITLE,
            category: null,
            coverPhoto: null,
            coverVersion: null,
            ...way,
          },
        ]
      : [],
    nextCursor: null,
    ...(hasCodes && { hasCodes: true as const }),
  },
});
const searchParams = Promise.resolve({});
const open = async () =>
  renderInTheme(
    await CoursePage({ params: Promise.resolve({ courseId: COURSE_ID }), searchParams }),
  );
const answers = (offer: Offered) => vi.mocked(fetchOffer).mockResolvedValue(offer);
const signIn = (hasCatalog?: true) =>
  vi
    .mocked(loadMe)
    .mockResolvedValue({ kind: 'ok', me: { ...personWith(), ...(hasCatalog && { hasCatalog }) } });

beforeEach(() => {
  resetNavigation(`/courses/${COURSE_ID}`);
  resetRequest();
  signIn(true);
  vi.mocked(readMyCourse).mockResolvedValue(refused);
  vi.mocked(readMyOutline).mockResolvedValue(refused);
  vi.mocked(fetchOffer).mockReset();
  vi.mocked(enrollInCourse).mockReset();
  vi.mocked(joinCourseByCode).mockReset();
});
afterEach(cleanup);

describe('the link of a course the person is not enrolled in', () => {
  it('enrolls them, and then opens the course', async () => {
    answers(offered({}));
    vi.mocked(enrollInCourse).mockResolvedValue({ ok: true, data: { status: 'joined' } });
    await open();
    expect(fetchOffer).toHaveBeenCalledWith(COURSE_ID);
    expect(screen.queryByText(CLOSED)).toBeNull();
    expect(screen.getByText(`You can enroll in “${TITLE}” yourself.`)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: `Enroll in ${TITLE}` }));
    await waitFor(() => expect(navigation.refresh).toHaveBeenCalledTimes(1));
    expect(enrollInCourse).toHaveBeenCalledWith(COURSE_ID);
  });

  it('says so in Spanish to a person who chose it', async () => {
    answers(offered({}));
    const page = await CoursePage({
      params: Promise.resolve({ courseId: COURSE_ID }),
      searchParams,
    });
    renderInTheme(<LanguageProvider language="es">{page}</LanguageProvider>);
    expect(screen.getByText(`Puedes inscribirte por tu cuenta en “${TITLE}”.`)).toBeTruthy();
    expect(screen.queryByText(/^You can enroll/)).toBeNull();
  });

  it('offers the same behind the link of a lesson in it', async () => {
    answers(offered({}));
    const params = Promise.resolve({ courseId: COURSE_ID, itemId: COURSE_ID });
    renderInTheme(await ItemPage({ params, searchParams }));
    expect(screen.getByRole('button', { name: `Enroll in ${TITLE}` })).toBeTruthy();
  });

  it('sends their request, and says that they asked', async () => {
    answers(offered({ join: 'ask' }));
    vi.mocked(enrollInCourse).mockResolvedValue({ ok: true, data: { status: 'requested' } });
    await open();
    fireEvent.click(screen.getByRole('button', { name: `Ask to join ${TITLE}` }));
    expect(await screen.findByText(/^You asked to join/)).toBeTruthy();
    expect(screen.getByRole('button').textContent).toBe('Requested');
    expect(navigation.refresh).not.toHaveBeenCalled();
  });

  it.each([
    ['waitlist', 'Join the waitlist', /is full\. Join the waitlist/],
    ['requested', 'Requested', /^You asked to join/],
    ['waitlisted', 'On the waitlist', /You are on the waitlist/],
  ] as const)('shows what the person can do or did: %s', async (join, word, words) => {
    answers(offered({ join }));
    await open();
    expect(screen.getByRole('button').textContent).toBe(word);
    expect(screen.getByText(words)).toBeTruthy();
  });

  it('asks for the code of the course, and takes only that one', async () => {
    answers(offered({ needsCode: true }, true));
    vi.mocked(joinCourseByCode).mockResolvedValue({
      ok: true,
      data: { status: 'joined', courseId: COURSE_ID },
    });
    await open();
    fireEvent.click(screen.getByRole('button', { name: `Join with a code: ${TITLE}` }));
    fireEvent.change(screen.getByLabelText('Code'), { target: { value: 'MKCD 2222' } });
    fireEvent.click(screen.getByRole('button', { name: 'Join' }));
    await waitFor(() =>
      expect(joinCourseByCode).toHaveBeenCalledWith({ code: 'MKCD 2222', courseId: COURSE_ID }),
    );
  });

  it('asks for the code of a course that is not listed, without its name', async () => {
    answers(offered(null, true));
    const { container } = await open();
    expect(screen.getByRole('button', { name: 'Join with a code' })).toBeTruthy();
    expect(container.textContent).not.toContain(TITLE);
  });

  it('draws the page again when the course is gone by now', async () => {
    answers(offered({}));
    vi.mocked(enrollInCourse).mockResolvedValue({
      ok: false,
      failure: { code: 'not_found', status: 404, requestId: null },
    });
    await open();
    fireEvent.click(screen.getByRole('button'));
    await waitFor(() => expect(navigation.refresh).toHaveBeenCalledTimes(1));
  });
});

describe('the link of a course nobody can join', () => {
  const isClosed = async () => {
    await open();
    expect(screen.getByText(CLOSED)).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  };

  it('keeps its words, and asks nothing where the company offers no course', async () => {
    signIn();
    await isClosed();
    expect(fetchOffer).not.toHaveBeenCalled();
  });

  it('keeps its words where other courses can be joined', async () => {
    answers(offered(null));
    await isClosed();
  });

  it('offers no other course, should the API answer with one', async () => {
    answers(offered({ id: 'aaaaaaaa-0000-4000-8000-000000000009' }));
    await isClosed();
  });

  it('keeps its words when nobody could say', async () => {
    vi.mocked(fetchOffer).mockRejectedValue(new Error('offline'));
    await isClosed();
  });
});
