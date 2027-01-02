import { cleanup } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { aCourse } from '../../../../../../test/courses';
import { anItem, moduleId, theModules } from '../../../../../../test/modules';
import { renderInTheme } from '../../../../../../test/render';
import { COPY_COURSE, START_AGAIN } from '../../_copy/copy';
import { MarkNotice, type Mark } from '../MarkNotice';

afterEach(cleanup);

const AT = { at: '2095-01-05T14:00:00.000Z' };
const said = (mark: Mark, opens: { lesson?: object; module?: object }, course = aCourse()) => {
  const item = { ...anItem(1, 'Guide'), ...(opens.lesson && { opens: opens.lesson }) };
  const module = {
    id: moduleId(1),
    title: 'Basics',
    items: [item],
    ...(opens.module && { opens: opens.module }),
  };
  const modules = theModules({ modules: [module] as ReturnType<typeof theModules>['modules'] });
  const content = { kind: 'modules', modules } as Parameters<typeof MarkNotice>[0]['content'];
  cleanup();
  return renderInTheme(<MarkNotice mark={mark} course={course} content={content} />).container
    .textContent;
};

it('says after copying that the copy has the same days, only when there are any', () => {
  expect(said('copied', { lesson: AT })).toContain(COPY_COURSE.sameDays);
  expect(said('copied', { module: AT })).toContain(COPY_COURSE.sameDays);
  expect(said('again', { lesson: AT })).toContain(COPY_COURSE.sameDays);
  expect(said('copied', { lesson: { afterDays: 7 } })).not.toContain(COPY_COURSE.sameDays);
  expect(said('copied', {})).not.toContain(COPY_COURSE.sameDays);
  expect(said('changed', { lesson: AT })).not.toContain(COPY_COURSE.sameDays);
});

it('says of a copy who would get it by its category, until it is published', () => {
  const inSafety = COPY_COURSE.inCategory('Safety');
  const draft = (category: string | null) => aCourse({ published: false, category });
  expect(said('copied', {}, draft('Safety'))).toContain(inSafety);
  expect(said('copied', {}, aCourse({ published: true, category: 'Safety' }))).not.toContain(
    inSafety,
  );
  expect(said('changed', {}, draft('Safety'))).not.toContain(inSafety);
  expect(said('copied', {}, draft(null))).not.toContain(START_AGAIN.noCategory);
  expect(said('again', {}, draft(null))).toContain(START_AGAIN.noCategory);
  expect(said('offered', {}, draft(null))).toContain(START_AGAIN.noCategory);
  expect(said('again', {}, draft('Safety'))).toContain(inSafety);
});
