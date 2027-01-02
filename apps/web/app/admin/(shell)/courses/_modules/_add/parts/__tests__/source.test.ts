import { describe, expect, it } from 'vitest';
import type { CourseModules } from '../../../../../../../_api/course-shape';
import { anItem, itemId, moduleId, theModules } from '../../../../../../../../test/modules';
import { isSourceChanged, partsRefused, PARTS_COPY } from '../parts-copy';
import { countOf, NONE, sourceOf, tickLesson, tickModule } from '../source';
import type { ApiFailure } from '../../../../../../../_api/call';

const COACH = { kind: 'coach', url: 'https://coach.example.org/call' } as never;
const modules: CourseModules['modules'] = [
  { id: moduleId(1), title: 'Basics', items: [anItem(1, 'One'), anItem(2, 'Two')] },
  { id: moduleId(2), title: '', items: [anItem(3, 'Three', { hidden: true })] },
  { id: moduleId(3), title: 'Talk', hidden: true, items: [anItem(4, 'Coach', { content: COACH })] },
  { id: moduleId(4), title: 'Empty', items: [] },
];
const source = sourceOf(theModules({ modules }));
const [basics, practice, talk, empty] = source.modules;

describe('what can be taken from a course', () => {
  it('is every module with lessons, by its name or its place', () => {
    expect(source.modules.map(({ title, canTake }) => [title, canTake])).toEqual([
      ['Basics', true],
      ['Module 2', true],
      ['Talk', false],
      ['Empty', false],
    ]);
    expect(practice?.lessons[0]).toMatchObject({ hidden: true, canTake: true });
    expect(talk).toMatchObject({ hidden: true, lessons: [{ canTake: false }] });
    expect(empty?.lessons).toEqual([]);
  });

  it('is the lesson alone for a course without modules', () => {
    const [part] = theModules().modules;
    const undivided = [{ ...part!, title: null, items: [anItem(1, 'One')] }];
    expect(sourceOf(theModules({ modules: undivided })).modules[0]?.isModule).toBe(false);
  });
});

describe('choosing', () => {
  it('counts a lesson of a chosen module once', () => {
    const one = tickLesson(NONE, itemId(1), true);
    const both = tickLesson(one, itemId(3), true);
    expect(countOf(source, both)).toBe(2);
    const whole = tickModule(both, basics!, true);
    expect(whole).toEqual({ modules: [moduleId(1)], lessons: [itemId(3)] });
    expect(countOf(source, whole)).toBe(3);
    expect(tickModule(whole, basics!, false)).toEqual({ modules: [], lessons: [itemId(3)] });
    expect(tickLesson(whole, itemId(3), false).lessons).toEqual([]);
    expect(countOf(null, whole)).toBe(1);
  });
});

describe('what is said of a refusal', () => {
  const failure = (code: ApiFailure['code'], path?: string): ApiFailure => ({
    code,
    status: 409,
    requestId: null,
    ...(path && { paths: [path] }),
  });
  it('is about the place the API names, and never its own words', () => {
    const changed = failure('conflict', 'body.fromRevision');
    expect(isSourceChanged(changed)).toBe(true);
    expect(isSourceChanged(failure('modules_changed'))).toBe(false);
    const said = [
      changed,
      failure('modules_changed'),
      failure('not_found', 'body.fromCourseId'),
      failure('not_found'),
      failure('conflict', 'wasPublished'),
      failure('conflict', 'modules'),
      failure('conflict', 'body.moduleIds'),
      failure('conflict', 'durationSeconds'),
      failure('conflict'),
    ].map(partsRefused);
    expect(new Set(said).size).toBe(said.length);
    expect(said).not.toContain(PARTS_COPY.lost);
  });
});
