'use client';

import type { CheckedCourseFile } from '@open-lms/contracts';
import { Button } from '@open-lms/maker-ui';
import { Fragment, useEffect, useId, useRef, type JSX } from 'react';
import { moduleName } from '../../../../_api/module-name';
import { FILE_COPY as C } from '../_copy/course-file';
import { holdsText, itemLabel, kindLabel } from '../_copy/courses';
import { OpeningLine } from '../_modules/OpeningLine';
import { partsOf, PartsContext } from '../_modules/parts';
import { Reasons, Technical } from '../_package/styles';
import * as U from '../_upload/styles';
import { ToolsLeftOut } from './Made';

type Module = NonNullable<CheckedCourseFile['modules']>[number];
type Lesson = Module['lessons'][number];

const DOT = ' \u00b7 ';
const TOOLS = { course: C.willToolGo, lessons: C.willToolsGo };

/** "Web page, optional, hidden". */
const aboutLesson = ({ optional, hidden, ...lesson }: Lesson): string =>
  [itemLabel(lesson), optional && 'optional', hidden && 'hidden'].filter(Boolean).join(', ');

/** "First aid, 1 lesson, hidden". */
function aboutModule({ title, lessons, hidden }: Module, place: number): string {
  const count = lessons.length === 1 ? '1 lesson' : `${lessons.length} lessons`;
  return [moduleName(title, place), count, hidden && 'hidden'].filter(Boolean).join(', ');
}

/** In words the page of the course uses, so that the two can be compared. */
function holdsOf(modules: readonly Module[]): string {
  const lessons = modules.flatMap((module) => module.lessons);
  const optional = lessons.filter((lesson) => lesson.optional).length;
  return holdsText({ modules: modules.length, items: lessons.length - optional, optional });
}

/** Its lessons in their order, with the texts that learners read between them. */
function Lessons({ module: { lessons, textBelow } }: { module: Module }): JSX.Element | null {
  return lessons.length === 0 && !textBelow ? null : (
    <Reasons>
      {lessons.map((lesson, at) => (
        <Fragment key={at}>
          {lesson.textAbove ? <li>{C.text(lesson.textAbove)}</li> : null}
          <li>
            {`${lesson.title} (${aboutLesson(lesson)})`}
            <OpeningLine opens={lesson.opens} before={DOT} />
          </li>
        </Fragment>
      ))}
      {textBelow ? <li>{C.text(textBelow)}</li> : null}
    </Reasons>
  );
}

/** What one of them can wait for, by the id it has in this answer. */
const namesOf = (modules: readonly Module[]) =>
  partsOf(
    modules.map(({ id = '', lessons, ...module }) => ({
      ...module,
      key: id,
      items: lessons.map((lesson) => ({ ...lesson, key: lesson.id ?? '', name: lesson.title })),
    })),
  );

function Inside({ modules }: { modules: readonly Module[] }): JSX.Element {
  const title = useId();
  return (
    <section aria-labelledby={title}>
      <U.FileName as="h3" id={title}>
        {C.inside}
      </U.FileName>
      <PartsContext.Provider value={{ parts: namesOf(modules), choices: [] }}>
        {modules.map((module, index) => (
          // Two modules can have one name, and their order never changes.
          <Technical key={index} open={modules.length === 1}>
            <summary>
              {aboutModule(module, index + 1)}
              <OpeningLine opens={module.opens} before={DOT} />
            </summary>
            <Lessons module={module} />
          </Technical>
        ))}
      </PartsContext.Provider>
    </section>
  );
}

/** What a course without modules is, or that there is nothing in it. */
const aboutWhole = ({ kind, toolsLeftOut }: CheckedCourseFile): string | null => {
  if (kind !== null) {
    return kindLabel(kind);
  }
  return toolsLeftOut.length > 0 ? null : C.nothingInside;
};

export interface ReadyProps {
  checked: CheckedCourseFile;
  onMake: () => void;
  onAnother: () => void;
}

/** What the file would make. Nothing is made until someone asks for it. */
export function Ready({ checked, onMake, onAnother }: ReadyProps): JSX.Element {
  const title = useRef<HTMLHeadingElement>(null);
  // What had focus is gone.
  useEffect(() => title.current?.focus(), []);
  const { modules } = checked;
  const about = modules ? holdsOf(modules) : aboutWhole(checked);
  return (
    <U.Body>
      <U.Title ref={title} tabIndex={-1}>
        {C.readyTitle}
      </U.Title>
      <U.FileName>{checked.title}</U.FileName>
      {about ? <U.Soft>{about}</U.Soft> : null}
      {modules && modules.length > 0 ? <Inside modules={modules} /> : null}
      <ToolsLeftOut toolsLeftOut={checked.toolsLeftOut} words={TOOLS} />
      {checked.uploadsLater ? <U.Soft>{C.uploadsLater}</U.Soft> : null}
      <U.Soft>{C.ready}</U.Soft>
      <U.Buttons>
        <Button onClick={onMake}>{C.make}</Button>
        <Button variant="secondary" onClick={onAnother}>
          {C.another}
        </Button>
      </U.Buttons>
    </U.Body>
  );
}
