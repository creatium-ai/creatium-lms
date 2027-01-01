'use client';

import { CheckIcon, ChevronDownIcon } from '@open-lms/maker-ui';
import { Fragment, useId, useState, type JSX } from 'react';
import type { MyModule, MyOutline } from '../../_api/my-outline';
import { VisuallyHidden } from '../../admin/_ui/parts';
import { percentOf } from '../_courses/course-row';
import { useCalls } from './calls';
import { Aside, BetweenLessons, ModuleTitle, Name, Number, Rows } from './Curriculum.styles';
import { CurriculumRow, type Lesson } from './CurriculumRow';
import { CurriculumSheet } from './CurriculumSheet';
import { doneIn, requiredItems, visibleModules } from './outline-model';
import { shareOf } from './use-course';

const CHECK = 16;

interface ModuleProps {
  module: MyModule;
  number: number;
  courseId: string;
  currentId: string;
  /** The only module there is: nothing to close. */
  alone: boolean;
}

/** Its number, its name, and how many of its lessons are done. */
function ModuleName({ module, number }: Pick<ModuleProps, 'module' | 'number'>): JSX.Element {
  const required = module.items.filter((item) => !item.optional);
  const done = doneIn(required);
  const total = required.length;
  const all = total > 0 && done === total;
  return (
    <>
      <Number data-done={all} aria-hidden="true">
        {all ? <CheckIcon size={CHECK} /> : number}
      </Number>
      <Name>{module.title}</Name>{' '}
      <Aside>
        {total === 0 && 'Optional'}
        {all && 'Done'}
        {done < total && (
          <>
            {done} of {total}
            <VisuallyHidden> done</VisuallyHidden>
          </>
        )}
      </Aside>
    </>
  );
}

function Module({ module, number, courseId, currentId, alone }: ModuleProps): JSX.Element {
  const { itemPath } = useCalls();
  const list = useId();
  const [open, setOpen] = useState(module.items.some(({ id }) => id === currentId));
  const name = <ModuleName module={module} number={number} />;
  return (
    <section>
      <ModuleTitle>
        {alone ? (
          <span>{name}</span>
        ) : (
          <button
            type="button"
            aria-expanded={open}
            aria-controls={list}
            onClick={() => setOpen(!open)}
          >
            {name}
            <ChevronDownIcon />
          </button>
        )}
      </ModuleTitle>
      <Rows id={list} hidden={!open && !alone}>
        {module.items.map((item) => (
          <Fragment key={item.id}>
            {item.textAbove && <BetweenLessons>{item.textAbove}</BetweenLessons>}
            <CurriculumRow
              lesson={item}
              href={itemPath(courseId, item.id)}
              isCurrent={item.id === currentId}
            />
          </Fragment>
        ))}
        {module.textBelow && <BetweenLessons>{module.textBelow}</BetweenLessons>}
      </Rows>
    </section>
  );
}

interface CurriculumProps {
  outline: MyOutline;
  currentId: string;
}

/** Every module of the course and how far it is, with the lessons of the open one. A locked one says what it opens after. */
export function Curriculum({ outline, currentId }: CurriculumProps): JSX.Element {
  const items = requiredItems(outline);
  const done = doneIn(items);
  const modules = visibleModules(outline.modules);
  return (
    <CurriculumSheet
      value={done / (items.length || 1)}
      progress={`${done} of ${items.length} done`}
    >
      {modules.map((module, index) => (
        <Module
          key={module.id}
          module={module}
          number={index + 1}
          courseId={outline.courseId}
          currentId={currentId}
          alone={modules.length === 1}
        />
      ))}
    </CurriculumSheet>
  );
}

const progressOf = (lesson: Lesson): string =>
  lesson.state === 'not_started' ? 'Not started' : `${percentOf(shareOf(lesson))}% done`;

/** The same sheet for a course of one lesson: how far it is, and that lesson. */
export function OneLesson({ lesson, href }: { lesson: Lesson; href: string }): JSX.Element {
  return (
    <CurriculumSheet value={shareOf(lesson)} progress={progressOf(lesson)}>
      <Rows>
        <CurriculumRow lesson={lesson} href={href} isCurrent isOnly />
      </Rows>
    </CurriculumSheet>
  );
}
