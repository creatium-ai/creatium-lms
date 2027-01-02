import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../test/render';
import type { CourseCard, LearnerHome } from '../../../_home/model';
import { Home } from '../Home';
import { Loading } from '../loading/Loading';
import { CoachTalk } from '../parts';
import { SECTION_ICONS } from '../../_shared/section-icons';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../test/next-navigation')).navigationMock,
);

const skills = (count: number): LearnerHome['skills'] =>
  Array.from({ length: count }, (_, index) => ({
    id: `s${index + 1}`,
    title: `Skill ${index + 1}`,
    score: 50,
    href: `/skills/s${index + 1}`,
  }));
const cover = '/a-picture.webp';
const courses: CourseCard[] = [
  { id: 'a', title: 'Fire safety', cover, state: 'in_progress', percent: 40, href: '/courses/a' },
  { id: 'b', title: 'First aid', cover, state: 'not_started', percent: null, href: '/courses/b' },
  { id: 'c', title: 'Ladders', cover, state: 'completed', percent: 100, href: '/courses/c' },
];
const NOTHING: LearnerHome = {
  coach: null,
  skills: [],
  courses: null,
  hasMore: false,
  hasFinishedAll: false,
  active: null,
};
const show = (home: Partial<LearnerHome>) => renderInTheme(<Home home={{ ...NOTHING, ...home }} />);
const titles = () => screen.getAllByRole('heading', { level: 2 }).map((title) => title.textContent);

afterEach(cleanup);

describe('the skill cards', () => {
  it('has no arrows when two rows hold them at every width', () => {
    show({ skills: skills(2) });
    expect(titles()).toHaveLength(2);
    expect(screen.queryByRole('button', { name: 'Next' })).toBeNull();
  });
});

describe('the courses, while there are no skills', () => {
  it('shows each with its state and how far it is', () => {
    show({ courses });
    const list = within(screen.getByRole('list', { name: 'Your courses' }));
    expect(list.getAllByRole('listitem').map((card) => card.textContent)).toEqual([
      'Fire safety40%ContinueUpskill',
      'First aidStartUpskill',
      'Ladders100%OpenUpskill',
    ]);
    expect(screen.getByRole('img', { name: 'In progress' })).toBeTruthy();
    const hrefOf = (name: string) => screen.getByRole('link', { name }).getAttribute('href');
    expect(hrefOf('Continue Fire safety')).toBe('/courses/a');
    expect(hrefOf('Start First aid')).toBe('/courses/b');
    expect(hrefOf('Upskill in Fire safety')).toBe('/courses/a/upskill');
  });

  it('says when the next lesson of the active course opens, in place of Continue', () => {
    const active: LearnerHome['active'] = {
      ...courses[0]!,
      action: 'Open',
      upskillHref: '/upskill/a',
      unit: 'Modules',
      modules: [],
    };
    show({ courses, active: { ...active, opensAt: '2095-01-05T14:00:00.000Z' } });
    const cards = () => screen.getAllByRole('listitem').map((card) => card.textContent);
    expect(cards()).toEqual([
      'Fire safetyNext lesson opens Jan 5, 209540%OpenUpskill',
      'First aidStartUpskill',
      'Ladders100%OpenUpskill',
    ]);
    cleanup();
    show({ courses, active });
    expect(cards()[0]).toBe('Fire safety40%ContinueUpskill');
  });

  it('says on a finished one that access to it ended, and opens its page with nothing to train', () => {
    const closed = { endsAt: '2026-01-14T23:59:59.000Z', ended: true };
    show({ courses: [{ ...courses[2]!, closed }] });
    expect(screen.getByRole('listitem').textContent).toBe(
      'LaddersYour access ended on Jan 14, 2026100%Open',
    );
    expect(screen.getByRole('link', { name: 'Open Ladders' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Upskill in Ladders' })).toBeNull();
  });

  it.each([
    ['none yet', [], 'No courses yet', 'When someone enrolls you in a course, it shows here.'],
    ['not loaded', null, 'Your courses could not load.', null],
  ])('says so on one small card, with no wide panel around it: %s', (_, none, title, text) => {
    const { container } = show({ courses: none });
    expect(screen.getByRole('heading', { level: 1, name: 'Home' })).toBeTruthy();
    expect(titles()).toEqual([title]);
    expect(text === null || screen.getByText(text)).toBeTruthy();
    expect(screen.queryAllByRole('button', { name: 'Try again' })).toHaveLength(text ? 0 : 1);
    expect(container.querySelector('[data-coach]')).toBeNull();
    expect(container.querySelector('path')?.getAttribute('d')).toBe(SECTION_ICONS.courses);
  });

  it('says so when every course is finished and none is left to show', () => {
    show({ courses: [], hasFinishedAll: true });
    expect(titles()).toEqual(['You have finished all your courses.']);
  });

  it('gives the cards all of the page until a coach is connected', () => {
    const { container } = show({ courses, coach: { name: 'Coach', image: null, href: null } });
    expect(screen.queryByRole('region', { name: 'Your coach' })).toBeNull();
    expect(screen.queryByText('Not connected yet')).toBeNull();
    expect(container.querySelector('[data-coach="off"]')).toBeTruthy();
    expect(screen.getByRole('list', { name: 'Your courses' })).toBeTruthy();
  });

  it.each([
    ['off', null],
    ['on', 'https://coach.example.org'],
  ])('draws the place of the coach while it loads only when one is connected: %s', (is, href) => {
    const { container } = renderInTheme(
      <CoachTalk coach={{ name: 'Ada', image: null, href }}>
        <Loading screen="home" hasCoach />
      </CoachTalk>,
    );
    expect(container.querySelector('[data-coach]')?.getAttribute('data-coach')).toBe(is);
  });

  it('keeps the card beside the coach when there is one', () => {
    const coach = { name: 'Ada', image: null, href: 'https://coach.example.org' };
    const { container } = show({ courses: [], coach });
    const beside = within(container.querySelector<HTMLElement>('[data-coach="on"]')!);
    expect(beside.getByRole('region', { name: 'Your coach' })).toBeTruthy();
    expect(beside.getByRole('heading', { name: 'No courses yet' })).toBeTruthy();
  });
});
