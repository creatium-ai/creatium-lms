import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { learningSummary, myCourse } from '../../../test/learning';
import { signedInAs } from '../../../test/me';
import { resetRequest } from '../../../test/next-headers';
import { navigation, resetNavigation } from '../../../test/next-navigation';
import { renderInTheme } from '../../../test/render';
import { readAiCoach } from '../../_api/ai-coach';
import type { ApiFailure } from '../../_api/call';
import { readCalendarLink } from '../../_api/calendar-link';
import { listMyConnections } from '../../_api/connections';
import { listMyCourses, readMyCourse, readMyProfile, readMySummary } from '../../_api/learning';
import { loadMe } from '../../_api/me';
import { listMyPaths } from '../../_api/my-paths';
import AnalyticsPage from '../analytics/page';
import CoachPage from '../coach/page';
import CoursePage, { generateMetadata } from '../courses/[courseId]/(course)/page';
import CoursesPage from '../courses/(list)/page';
import LearnerLayout from '../layout';
import HomePage from '../learner/(home)/page';
import PlayPage from '../play/page';
import SettingsPage from '../settings/page';
import UpskillPage, { generateMetadata as upskillTitle } from '../skills/[skillId]/page';

vi.mock(
  'next/navigation',
  async () => (await import('../../../test/next-navigation')).navigationMock,
);
vi.mock('next/headers', async () => (await import('../../../test/next-headers')).headersMock);
vi.mock('../../_api/ai-coach', async (load) => ({
  ...(await load<object>()),
  readAiCoach: vi.fn(),
}));
vi.mock('../../_api/my-notes', () => ({ readMyNotes: async () => ({ ok: false }) }));
vi.mock('../../_api/me', () => ({ loadMe: vi.fn() }));
vi.mock('../_announcements/latest', () => ({ latestNews: async () => null }));
vi.mock('../_glossary/load', () => ({ loadMyGlossary: async () => null }));
vi.mock('../_wiki/load', () => ({ loadWikiLink: async () => null }));
vi.mock('../../_api/connections', () => ({ listMyConnections: vi.fn() }));
vi.mock('../../_prior-learning/mine', () => ({ loadMyPriorLearning: vi.fn() }));
vi.mock('../../_api/calendar-link', () => ({
  readCalendarLink: vi.fn(async () => ({ ok: true, data: undefined })),
}));
vi.mock('../../_api/learning', () => ({
  listMyCourses: vi.fn(),
  readMyCourse: vi.fn(),
  readMyOutline: vi.fn(),
  readMyProfile: vi.fn(),
  readMySummary: vi.fn(),
}));
vi.mock('../../_api/my-skill-courses', () => ({
  readMySkillCourses: async () => ({ ok: true, data: { courses: [] } }),
}));
vi.mock('../../_api/skill-plans', () => ({
  readMySkillPlan: async () => ({ ok: true, data: { plan: null } }),
}));
vi.mock('../../_api/my-paths', () => ({ listMyPaths: vi.fn(), readMyPath: vi.fn() }));

const SKILL_ID = 'bab10bea-b66e-40d9-aa78-16a46718e1ff';
const PROFILE = {
  userId: '5f0c2a52-8f0e-4d5e-9a57-2f1f8f0c0a11',
  teams: [],
  skills: [{ skillId: SKILL_ID, name: 'Negotiation', level: 2, target: 4, gap: 2 }],
  weaknesses: [SKILL_ID],
  updatedAt: '2026-12-21T16:48:31.392Z',
};
const DOWN: ApiFailure = { code: 'unreachable', status: 0, requestId: null };

/** The page inside the frame, as a person sees it. */
const open = async (path: string, page: ReactNode) => {
  navigation.pathname = path;
  return renderInTheme(await LearnerLayout({ children: page }));
};
const NO_QUERY = Promise.resolve({});
const analytics = (skill?: string) => AnalyticsPage({ searchParams: Promise.resolve({ skill }) });
const course = (courseId: string) =>
  CoursePage({ params: Promise.resolve({ courseId }), searchParams: NO_QUERY });
const upskill = (skillId: string) => UpskillPage({ params: Promise.resolve({ skillId }) });
const title = () => screen.getByRole('heading', { level: 1 }).textContent;

beforeEach(() => {
  // Written on Paper. The home of Atlas has a test of its own.
  vi.stubEnv('LEARNER_THEME', 'paper');
  resetNavigation('/learner');
  resetRequest();
  vi.mocked(loadMe).mockReset().mockResolvedValue(signedInAs());
  // On, with nothing set: the coach of the install.
  vi.mocked(readAiCoach)
    .mockReset()
    .mockResolvedValue({
      ok: true,
      data: { isOn: true, remembers: true, name: null, url: null, picture: null },
    });
  vi.mocked(readMySummary).mockReset().mockResolvedValue({ ok: true, data: learningSummary() });
  vi.mocked(readMyProfile).mockReset().mockResolvedValue({ ok: true, data: PROFILE });
  vi.mocked(readMyCourse).mockReset();
  vi.mocked(listMyPaths)
    .mockReset()
    .mockResolvedValue({ ok: true, data: { items: [], nextCursor: null } });
  vi.mocked(listMyCourses)
    .mockReset()
    .mockResolvedValue({ ok: true, data: { items: [], nextCursor: null } });
});
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

describe('with sample data', () => {
  beforeEach(() => {
    vi.stubEnv('LMS_SAMPLE_LEARNER', 'true');
    vi.stubEnv('NODE_ENV', 'development');
  });

  it('needs no API', async () => {
    await open('/learner', await HomePage({}));
    await open('/courses', await CoursesPage({}));
    await open('/courses/sales-onboarding', await course('sales-onboarding'));
    expect(loadMe).not.toHaveBeenCalled();
    expect(listMyCourses).not.toHaveBeenCalled();
    await open('/settings', await SettingsPage({ searchParams: NO_QUERY }));
    expect(listMyConnections).not.toHaveBeenCalled();
    expect(readCalendarLink).not.toHaveBeenCalled();
    await open('/analytics', await analytics());
    await open('/skills/closing-deals', await upskill('closing-deals'));
    expect(readMyCourse).not.toHaveBeenCalled();
    expect(readMySummary).not.toHaveBeenCalled();
    expect(readMyProfile).not.toHaveBeenCalled();
  });

  it('shows the coach and every skill with its score', async () => {
    await open('/learner', await HomePage({}));
    const coach = screen.getByRole('region', { name: 'Your coach' });
    expect(within(coach).getByRole('link', { name: 'Talk to your coach' })).toBeTruthy();
    const cards = within(screen.getByRole('list', { name: 'Your skills' })).getAllByRole(
      'listitem',
    );
    expect(cards.map((card) => card.textContent)).toEqual([
      'Lead generation20%Needs work',
      'Discovery calls0%Needs work',
      'Closing dealsNo score yetNot started',
      'Sales operations50%On track',
    ]);
  });

  it('opens a skill from every card, with Home still marked', async () => {
    await open('/learner', await HomePage({}));
    const list = within(screen.getByRole('list', { name: 'Your skills' }));
    const links = list.getAllByRole('link', { name: /^(?!Analytics for)/ });
    const paths = links.map((link) => link.getAttribute('href') ?? '');
    expect(paths).toHaveLength(4);
    for (const path of paths) {
      cleanup();
      await open(path, await upskill(path.replace('/skills/', '')));
      expect(screen.getByRole('link', { name: 'Home' }).getAttribute('aria-current')).toBe('true');
    }
  });

  it('opens the asked course and the asked skill', async () => {
    await open('/courses/sales-onboarding', await course('sales-onboarding'));
    expect(title()).toBe('Sales onboarding');
    cleanup();
    await open('/analytics', await analytics('closing-deals'));
    expect(screen.getByRole('button', { name: 'Closing deals', pressed: true })).toBeTruthy();
    const params = Promise.resolve({ courseId: 'sales-onboarding' });
    expect(await generateMetadata({ params, searchParams: NO_QUERY })).toEqual({
      title: 'Sales onboarding · Your LMS',
    });
  });

  it('gives each item of a course an address of its own', async () => {
    await open('/courses/sales-onboarding', await course('sales-onboarding'));
    const modules = screen.getAllByRole('button', { expanded: false });
    modules.forEach((module) => fireEvent.click(module));
    const item = screen.getByRole('link', { name: 'Open Ask the sales coach' });
    expect(item.getAttribute('href')).toBe('/play?item=ask-the-sales-coach');
  });

  it('says so for a course or a skill that is not there', async () => {
    await open('/courses/nope', await course('nope'));
    expect(title()).toBe('This course does not exist');
    cleanup();
    await open('/skills/nope', await upskill('nope'));
    expect(title()).toBe('This page does not exist');
  });
});

describe('in production, even with the sample setting on', () => {
  beforeEach(() => {
    vi.stubEnv('LMS_SAMPLE_LEARNER', 'true');
    vi.stubEnv('NODE_ENV', 'production');
    vi.mocked(listMyConnections).mockResolvedValue({ ok: true, data: { items: [] } });
  });

  it.each([
    ['/learner', () => HomePage({}), 'Home', /^No courses yet$/],
    ['/coach', () => CoachPage({}), 'Your coach', /not connected yet/],
    ['/play', () => PlayPage({}), 'Your course', /not connected yet/],
  ])('says what is missing on %s, with the real person', async (path, page, heading, text) => {
    vi.mocked(readMyProfile).mockResolvedValue({ ok: true, data: { ...PROFILE, skills: [] } });
    await open(path, await page());
    expect(title()).toBe(heading);
    expect(screen.getByText(text)).toBeTruthy();
    expect(screen.getByText('Someone Example, open menu')).toBeTruthy();
    expect(screen.queryByText(/Your logo|Your company/)).toBeNull();
  });

  it('has the real person in Settings, and no apps where none are turned on', async () => {
    await open('/settings', await SettingsPage({ searchParams: NO_QUERY }));
    expect(title()).toBe('Settings');
    const card = within(screen.getByRole('region', { name: 'Your profile' }));
    expect(card.getByRole('heading', { name: 'Someone Example' })).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Your apps' })).toBeNull();
  });

  it('shows the course with the coach from the settings below it', async () => {
    vi.mocked(readMyProfile).mockResolvedValue({ ok: true, data: { ...PROFILE, skills: [] } });
    vi.stubEnv('LMS_COACH_URL', 'https://coach.example.org/i/1');
    vi.stubEnv('LMS_COACH_NAME', 'Ada');
    vi.mocked(listMyCourses).mockResolvedValue({
      ok: true,
      data: { items: [myCourse()], nextCursor: null },
    });
    await open('/learner', await HomePage({}));
    const coach = within(screen.getByRole('region', { name: 'Your coach' }));
    const talk = coach.getByRole('button', { name: 'Talk to your coach' });
    expect(talk).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Ask your coach' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Start Fire safety at work' })).toBeTruthy();
  });

  it('says every course is finished only when the server holds no more', async () => {
    vi.mocked(readMyProfile).mockResolvedValue({ ok: true, data: { ...PROFILE, skills: [] } });
    const offline = { ...myCourse(), state: 'completed' as const, available: false };
    vi.mocked(listMyCourses).mockResolvedValueOnce({
      ok: true,
      data: { items: [offline], nextCursor: null },
    });
    await open('/learner', await HomePage({}));
    expect(screen.getByText('You have finished all your courses.')).toBeTruthy();
    cleanup();
    vi.mocked(listMyCourses)
      .mockResolvedValueOnce({ ok: true, data: { items: [offline], nextCursor: 'next' } })
      .mockResolvedValueOnce({ ok: true, data: { items: [myCourse()], nextCursor: null } });
    await open('/learner', await HomePage({}));
    expect(screen.queryByText(/finished all/)).toBeNull();
    expect(screen.getByRole('link', { name: 'Start Fire safety at work' })).toBeTruthy();
  });

  it('stops at a list that never ends, and says that the courses could not load', async () => {
    vi.mocked(readMyProfile).mockResolvedValue({ ok: true, data: { ...PROFILE, skills: [] } });
    const items = [{ ...myCourse(), available: false }];
    vi.mocked(listMyCourses).mockResolvedValue({ ok: true, data: { items, nextCursor: 'more' } });
    await open('/learner', await HomePage({}));
    expect(screen.getByText('Your courses could not load.')).toBeTruthy();
    expect(listMyCourses).toHaveBeenCalledTimes(50);
  });

  it('has no row for a coach that is not connected yet', async () => {
    vi.mocked(listMyCourses).mockResolvedValue({
      ok: true,
      data: { items: [myCourse()], nextCursor: null },
    });
    await open('/learner', await HomePage({}));
    expect(screen.getByRole('region', { name: 'Active course' })).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Your coach' })).toBeNull();
    expect(screen.queryByText('Not connected yet')).toBeNull();
    cleanup();
    vi.mocked(listMyCourses).mockResolvedValue({
      ok: true,
      data: { items: [], nextCursor: null },
    });
    await open('/learner', await HomePage({}));
    expect(screen.queryByText('Not connected yet')).toBeNull();
    cleanup();
    await open('/settings', await SettingsPage({ searchParams: NO_QUERY }));
    expect(screen.queryByText('Ask your coach')).toBeNull();
  });

  it('leads from the address of the coach to Home, where the coach is', async () => {
    vi.stubEnv('LMS_COACH_URL', 'https://coach.example.org/i/1');
    await expect(CoachPage({})).rejects.toThrow('NEXT_REDIRECT /');
    expect(navigation.redirect).toHaveBeenCalledWith('/learner');
  });

  it('still shows the coach when the courses could not load', async () => {
    vi.mocked(readMyProfile).mockResolvedValue({ ok: true, data: { ...PROFILE, skills: [] } });
    vi.stubEnv('LMS_COACH_URL', 'https://coach.example.org/i/1');
    vi.mocked(listMyCourses).mockResolvedValue({ ok: false, reason: 'unavailable' } as never);
    await open('/learner', await HomePage({}));
    expect(screen.getByRole('region', { name: 'Your coach' })).toBeTruthy();
    expect(screen.getByText('Your courses could not load.')).toBeTruthy();
  });
});

describe("the person's own skills and progress", () => {
  it('shows each skill on Home with its level, and a word only when a target says how it is going', async () => {
    const skills = [
      ...PROFILE.skills,
      { skillId: crypto.randomUUID(), name: 'Discovery', level: 4, target: 3 },
      { skillId: crypto.randomUUID(), name: 'Forecasting', level: 3 },
      { skillId: crypto.randomUUID(), name: 'Objections', target: 3 },
    ];
    vi.mocked(readMyProfile).mockResolvedValue({ ok: true, data: { ...PROFILE, skills } });
    await open('/learner', await HomePage({}));
    const cards = within(screen.getByRole('list', { name: 'Your skills' })).getAllByRole(
      'listitem',
    );
    expect(cards.map((card) => card.textContent)).toEqual([
      'NegotiationLevel 2 of 5Needs work',
      'DiscoveryLevel 4 of 5On track',
      'ForecastingLevel 3 of 5',
      'ObjectionsNo score yetNot started',
    ]);
    const link = screen.getByRole('link', { name: 'Negotiation' });
    expect(link.getAttribute('href')).toBe(`/skills/${SKILL_ID}`);
  });

  it('says so on Home when the profile cannot be read, never that there are no skills', async () => {
    vi.mocked(readMyProfile).mockResolvedValue({ ok: false, failure: DOWN });
    await open('/learner', await HomePage({}));
    expect(screen.getByText('We could not reach the server')).toBeTruthy();
    expect(screen.queryByText(/^You don['’]t have any courses yet\./)).toBeNull();
  });

  it('opens a skill of the profile, by name and level, with nothing invented under it', async () => {
    await open(`/skills/${SKILL_ID}`, await upskill(SKILL_ID));
    expect(title()).toBe('Negotiation');
    expect(screen.getByText('Level 2 of 5 · Target 4')).toBeTruthy();
    expect(screen.getByText('No courses here yet.')).toBeTruthy();
    const params = Promise.resolve({ skillId: SKILL_ID });
    expect(await upskillTitle({ params })).toEqual({ title: 'Negotiation · Your LMS' });
  });

  it('says so for a skill that is not in the profile', async () => {
    await open('/skills/closing-deals', await upskill('closing-deals'));
    expect(title()).toBe('This page does not exist');
  });

  it('opens analytics on all courses, or on the asked skill', async () => {
    await open('/analytics', await analytics());
    expect(screen.getByText('Not started').nextElementSibling?.textContent).toBe('1');
    cleanup();
    await open('/analytics', await analytics(SKILL_ID));
    expect(screen.getByRole('button', { name: 'Negotiation', pressed: true })).toBeTruthy();
  });

  it('shows no figures at all when either half of analytics cannot be read', async () => {
    for (const call of [readMySummary, readMyProfile]) {
      vi.mocked(call).mockResolvedValueOnce({ ok: false, failure: DOWN });
      await open('/analytics', await analytics());
      expect(screen.getByText('We could not reach the server')).toBeTruthy();
      expect(screen.queryByText('Finished')).toBeNull();
      cleanup();
    }
  });

  it('says so, and names no skill, when the profile cannot be read', async () => {
    vi.mocked(readMyProfile).mockResolvedValue({ ok: false, failure: DOWN });
    await open(`/skills/${SKILL_ID}`, await upskill(SKILL_ID));
    expect(screen.getByText('We could not reach the server')).toBeTruthy();
    const params = Promise.resolve({ skillId: SKILL_ID });
    expect(await upskillTitle({ params })).toEqual({ title: 'Skill · Your LMS' });
  });
});

it('shows the name of the install, in the page and in the browser tab', async () => {
  vi.stubEnv('LMS_NAME', 'Example Academy');
  await open('/learner', await HomePage({}));
  expect(screen.getByRole('link', { name: 'Example Academy' })).toBeTruthy();
  expect(screen.getByRole('contentinfo').textContent).toContain('Example Academy');
  const home = await import('../learner/(home)/page');
  expect(await home.generateMetadata({})).toEqual({ title: 'Home · Example Academy' });
});

it.each(['https://cdn.example.org/logo.svg', '/logo.svg'])(
  'shows the logo at %s in place of the name, which a screen reader still hears',
  async (address) => {
    vi.stubEnv('LMS_NAME', 'Example Academy');
    vi.stubEnv('LMS_LOGO', address);
    await open('/learner', await HomePage({}));
    const logo = within(screen.getByRole('link', { name: 'Example Academy' })).getByRole('img');
    expect(logo.getAttribute('src')).toBe(address);
  },
);

it.each(['javascript:alert(1)', '//elsewhere.example/logo.svg', 'http://example.org/logo.svg'])(
  'keeps the name when the logo address is %s',
  async (address) => {
    vi.stubEnv('LMS_NAME', 'Example Academy');
    vi.stubEnv('LMS_LOGO', address);
    await open('/learner', await HomePage({}));
    const link = screen.getByRole('link', { name: 'Example Academy' });
    expect(within(link).queryByRole('img')).toBeNull();
  },
);
