import { describe, expect, it, vi } from 'vitest';
import {
  choicesOf,
  defaultPhotoOf,
  defaultPictureOf,
  framed,
  pictureOf,
  withPhoto,
} from '../picture';

vi.mock('../defaults', () => ({
  DEFAULT_PICTURES: [
    { name: 'two-people-plans', src: '/one.webp', shows: 'Photo one' },
    { name: 'desk-forest', src: '/two.webp', shows: 'Photo two' },
    { name: 'notebook-window', src: '/three.webp', shows: 'Photo three', at: '80% 40%' },
    { name: 'team-table', src: '/four.webp', shows: 'Photo four' },
    { name: 'two-people-notes', src: '/five.webp', shows: 'Photo five' },
  ],
}));

const OWN = 'https://images.example.org/price.webp';
const FIVE = 5;
const TOPICS = ['Fire safety', 'Giving feedback', 'Discovery calls', 'Expense rules', 'First week'];
/** A library as people name one: a few topics, each in many numbered parts. */
const LIBRARY = TOPICS.flatMap((topic) =>
  Array.from({ length: 200 }, (_unused, part) => `${topic}, part ${part + 1}`),
);

function sharesOf(titles: readonly string[]): number[] {
  const counts = new Map<string, number>();
  for (const title of titles) {
    const picture = defaultPictureOf(title);
    counts.set(picture, (counts.get(picture) ?? 0) + 1);
  }
  return [...counts.values()].map((count) => count / titles.length);
}

describe('the picture of a course', () => {
  it('is its own when it has one', () => {
    expect(pictureOf({ title: 'Handling price objections', thumbnailUrl: OWN })).toBe(OWN);
  });

  it('is one of the five default pictures when it has none', () => {
    const picture = pictureOf({ title: 'Handling price objections', thumbnailUrl: null });
    expect(picture).toMatch(/^\/(one|two|three|four|five)\.webp$/);
  });
});

describe('the default picture of a course', () => {
  it('is the same every time for the same name', () => {
    const first = defaultPictureOf('Handling price objections');
    expect(defaultPictureOf('Handling price objections')).toBe(first);
  });

  it('does not change with capitals or with spaces around the name', () => {
    expect(defaultPictureOf('  HANDLING Price Objections ')).toBe(
      defaultPictureOf('handling price objections'),
    );
  });

  it('is a picture even for a name not typed yet', () => {
    expect(defaultPictureOf('')).toMatch(/\.webp$/);
  });

  it('uses all five across a library', () => {
    expect(sharesOf(LIBRARY)).toHaveLength(FIVE);
  });

  // An even spread gives each picture a fifth. The floor and ceiling leave room for chance.
  it('gives each of the five between 15% and 25% of a library of 1,000 courses', () => {
    const shares = sharesOf(LIBRARY);
    console.info(`default picture shares over ${LIBRARY.length} names: ${shares.join(', ')}`);
    expect(Math.min(...shares)).toBeGreaterThanOrEqual(0.15);
    expect(Math.max(...shares)).toBeLessThanOrEqual(0.25);
  });

  it('gives names that differ by one number different pictures more often than not', () => {
    const pairs = LIBRARY.slice(1).filter(
      (title, index) => defaultPictureOf(title) !== defaultPictureOf(LIBRARY[index] ?? ''),
    );
    expect(pairs.length / LIBRARY.length).toBeGreaterThan(0.6);
  });
});

describe('the picture chosen for a course', () => {
  const COURSE = { id: 'a-course', title: 'Handling price objections', thumbnailUrl: null };

  it('is the photo of that name, whatever the course is called', () => {
    const coverPhoto = 'team-table';
    expect(pictureOf({ ...COURSE, coverPhoto })).toBe('/four.webp');
    expect(pictureOf({ ...COURSE, coverPhoto, title: 'Renamed' })).toBe('/four.webp');
  });

  it('is the uploaded one, at an address that is new for each version', () => {
    const coverVersion = 'a-version';
    expect(pictureOf({ ...COURSE, coverVersion })).toBe(
      '/admin-api/courses/a-course/picture?v=a-version',
    );
  });

  it('is the default one when the photo is one this page does not know', () => {
    const picture = pictureOf({ ...COURSE, coverPhoto: 'newer-photo' });
    expect(picture).toBe(defaultPictureOf(COURSE.title));
  });
});

describe('the photos to choose from', () => {
  const NAME = 'Handling price objections';

  it('are five different ones, with the default first', () => {
    const names = choicesOf(NAME, '').map(({ name }) => name);
    expect(new Set(names).size).toBe(5);
    expect(names[0]).toBe(defaultPhotoOf(NAME)?.name);
  });

  it('always hold the chosen one, and never another number of them', () => {
    for (const { name } of LIBRARY.slice(0, 20).flatMap((title) => choicesOf(title, ''))) {
      const names = choicesOf(NAME, name).map((photo) => photo.name);
      expect(names).toContain(name);
      expect(new Set(names).size).toBe(5);
    }
  });

  it('leave a choice alone when the form is sent, and fill in the default for none', () => {
    expect(withPhoto({ coverPhoto: 'team-table' }, NAME).coverPhoto).toBe('team-table');
    expect(withPhoto({ coverPhoto: '' }, NAME).coverPhoto).toBe(defaultPhotoOf(NAME)?.name);
  });
});

describe('the part of a photo that stays in view', () => {
  it('is where the person is, when that is not the middle', () => {
    expect(framed('/three.webp')).toEqual({
      src: '/three.webp',
      'data-shared-cover': true,
      style: { objectPosition: '80% 40%' },
    });
  });

  it('marks only built-in pictures for the company tint', () => {
    expect(framed('/one.webp')).toEqual({ src: '/one.webp', 'data-shared-cover': true });
  });

  it.each([OWN, '/learner-api/me/courses/a/picture?v=2', '/admin-api/courses/a/picture?v=1'])(
    'is left alone for %s',
    (src) => {
      expect(framed(src)).toEqual({ src });
    },
  );
});
