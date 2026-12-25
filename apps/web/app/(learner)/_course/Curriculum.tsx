'use client';

import { useId, useState, type JSX } from 'react';
import type { MyModule, MyOutline } from '../../_api/my-outline';
import { VisuallyHidden } from '../../admin/_ui/parts';
import { percentOfAll } from '../../admin/_ui/percent';
import { percentOf } from '../_courses/course-row';
import { itemPath } from '../_ui/routes';
import { Aside, ModuleTitle, Name, Number, Rows } from './Curriculum.styles';
import { CurriculumRow, type Lesson } from './CurriculumRow';
import { CurriculumSheet } from './CurriculumSheet';
import { DownIcon, TickIcon } from './lesson-icons';
import { doneIn, itemsOf, visibleModules } from './outline-model';
import { shareOf } from './use-course';

const CHECK = { size: 14, strokeWidth: 2.4 };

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
  const done = doneIn(module.items);
  const total = module.items.length;
  const all = done === total;
  return (
    <>
      <Number data-done={all} aria-hidden="true">
        {all ? <TickIcon {...CHECK} /> : number}
      </Number>
      <Name>{module.title}</Name>{' '}
      <Aside>
        {all ? (
          'Done'
        ) : (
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
            <DownIcon size={16} strokeWidth={1.7} />
          </button>
        )}
      </ModuleTitle>
      <Rows id={list} hidden={!open && !alone}>
        {module.items.map((item) => (
          <CurriculumRow
            key={item.id}
            lesson={item}
            href={itemPath(courseId, item.id)}
            isCurrent={item.id === currentId}
          />
        ))}
      </Rows>
    </section>
  );
}

interface CurriculumProps {
  outline: MyOutline;
  currentId: string;
}

/** Every module of the course and how far it is, with the lessons of the open one. Any lesson opens at any time. */
export function Curriculum({ outline, currentId }: CurriculumProps): JSX.Element {
  const items = itemsOf(outline);
  const done = doneIn(items);
  const total = items.length;
  const modules = visibleModules(outline.modules);
  const progress = (
    <>
      {done} of {total} lessons<VisuallyHidden> done</VisuallyHidden>
    </>
  );
  return (
    <CurriculumSheet
      title={outline.title}
      value={done / total}
      percent={percentOfAll(done, total)}
      progress={progress}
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
  const value = shareOf(lesson);
  return (
    <CurriculumSheet
      title={lesson.title}
      value={value}
      percent={percentOf(value)}
      progress={progressOf(lesson)}
    >
      <Rows>
        <CurriculumRow lesson={lesson} href={href} isCurrent />
      </Rows>
    </CurriculumSheet>
  );
}
