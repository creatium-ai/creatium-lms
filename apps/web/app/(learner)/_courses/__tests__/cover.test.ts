import { describe, expect, it, vi } from 'vitest';
import { defaultPictureOf, pictureOf } from '../../../admin/(shell)/courses/_cover/picture';
import { coverOf } from '../cover';

vi.mock('../../../admin/(shell)/courses/_cover/defaults', () => ({
  DEFAULT_PICTURES: ['team-table', 'desk-forest', 'phone-notes'].map((name) => ({
    name,
    src: `/${name}.webp`,
    shows: name,
  })),
}));

const COURSE = { id: 'a-course', title: 'Price talk', coverPhoto: null, coverVersion: null };
const asAdmin = (course: Parameters<typeof coverOf>[0]) =>
  pictureOf({ ...course, thumbnailUrl: null });

describe('the picture of a course for a learner', () => {
  it.each(['Price talk', 'Fire safety', 'Fire safety, part 2', 'Lifting safely'])(
    'is the default one the admin area shows for %s, when nobody chose one',
    (title) => {
      const course = { ...COURSE, title };
      expect(coverOf(course)).toBe(defaultPictureOf(title));
      expect(coverOf(course)).toBe(asAdmin(course));
    },
  );

  it('is the chosen photo, as in the admin area', () => {
    for (const coverPhoto of ['team-table', 'desk-forest', 'phone-notes']) {
      const course = { ...COURSE, coverPhoto };
      expect(coverOf(course)).toBe(`/${coverPhoto}.webp`);
      expect(coverOf(course)).toBe(asAdmin(course));
    }
  });

  it('is the default one for a photo this version does not know, as in the admin area', () => {
    const course = { ...COURSE, coverPhoto: 'a-newer-photo' };
    expect(coverOf(course)).toBe(defaultPictureOf(COURSE.title));
    expect(coverOf(course)).toBe(asAdmin(course));
  });

  it('is the same version of an uploaded one, from the learner’s own address', () => {
    const course = { ...COURSE, coverVersion: 'a-version' };
    const file = '/courses/a-course/picture?v=a-version';
    expect(coverOf(course)).toBe(`/learner-api/me${file}`);
    expect(asAdmin(course)).toBe(`/admin-api${file}`);
  });
});
