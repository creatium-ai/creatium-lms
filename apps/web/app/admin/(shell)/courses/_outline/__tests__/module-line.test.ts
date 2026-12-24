import { describe, expect, it } from 'vitest';
import type { CurriculumItem } from '../course-modules';
import { moduleLine } from '../module-line';

const lineOf = (title: string, ...kinds: CurriculumItem['kind'][]) =>
  moduleLine({
    key: 'module',
    title,
    items: kinds.map((kind, index) => ({
      key: String(index),
      kind,
      name: `Lesson ${index + 1}`,
      about: '',
    })),
  });

describe('the quiet line under a module', () => {
  it.each([
    ['its only lesson by name', ['video'], 'Lesson 1'],
    ['one kind of several lessons', ['video', 'video'], 'Videos'],
    ['each kind once, in order', ['video', 'scorm', 'video'], 'Videos and a package'],
    ['both kinds of package as one', ['scorm', 'cmi5'], 'Packages'],
    ['three kinds', ['link', 'coach', 'lti'], 'A web page, a coach and an outside tool'],
  ] as const)('says %s', (_what, kinds, said) => {
    expect(lineOf('The basics', ...kinds)).toBe(said);
  });

  it('is left out where it would say nothing new, or not all of it', () => {
    expect(lineOf('The basics')).toBeNull();
    expect(lineOf('lesson 1', 'video')).toBeNull();
    expect(lineOf('The basics', 'video', 'other')).toBeNull();
  });
});
