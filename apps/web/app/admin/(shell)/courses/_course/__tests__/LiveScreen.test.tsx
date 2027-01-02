import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { aCourse } from '../../../../../../test/courses';
import { renderInTheme } from '../../../../../../test/render';
import { defaultPictureOf } from '../../_cover/picture';
import { LiveScreen } from '../LiveScreen';
import { toCard } from '../model';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('../../_cover/defaults', () => ({
  DEFAULT_PICTURES: [
    { name: 'two-people-plans', src: '/one.webp', shows: 'Photo one' },
    { name: 'desk-forest', src: '/two.webp', shows: 'Photo two' },
    { name: 'notebook-window', src: '/three.webp', shows: 'Photo three' },
    { name: 'team-table', src: '/four.webp', shows: 'Photo four' },
    { name: 'two-people-notes', src: '/five.webp', shows: 'Photo five' },
  ],
}));

const OWN_PICTURE = 'https://images.example.org/price.webp';
const show = (thumbnailUrl: string | null) =>
  renderInTheme(<LiveScreen course={toCard(aCourse({ thumbnailUrl }))} canEnrol />);
const picture = (container: HTMLElement) => container.querySelector('img')?.getAttribute('src');

afterEach(cleanup);

describe('the page that says a course is live', () => {
  it('names the course and offers to assign people', () => {
    show(null);
    expect(screen.getByText(aCourse().title)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Assign people' })).toBeTruthy();
  });

  it('shows how many of the lessons are optional', () => {
    const counts = { modules: 1, items: 1, optional: 2 };
    renderInTheme(<LiveScreen course={toCard(aCourse())} counts={counts} canEnrol />);
    expect(screen.getByText('1 module, 3 lessons, 2 optional')).toBeTruthy();
  });

  it.each([
    [null, ''],
    ['north-1', '/north-1'],
  ])('says what is in it, and copies the address learners open (%s)', async (address, start) => {
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    renderInTheme(
      <LiveScreen
        course={toCard(aCourse())}
        counts={{ modules: 1, items: 6 }}
        address={address}
        canEnrol
      />,
    );
    expect(screen.getByText('1 module, 6 lessons')).toBeTruthy();
    const link = `${window.location.origin}${start}/courses/${aCourse().id}`;
    expect(screen.getByText(link.replace(/^https?:\/\//, ''))).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Copy link' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(link));
    vi.unstubAllGlobals();
  });

  it('draws the course’s own picture when it has one', () => {
    expect(picture(show(OWN_PICTURE).container)).toBe(OWN_PICTURE);
  });

  it('draws the default picture of its name when it has none', () => {
    expect(picture(show(null).container)).toBe(defaultPictureOf(aCourse().title));
  });
});
