'use client';

import { Button, Checkbox, Notice } from '@open-lms/maker-ui';
import type { JSX, ReactNode } from 'react';
import { CoursePicker } from '../../../_assigned/CoursePicker';
import { Nothing } from '../../../_library/pick/styles';
import * as A from '../add-styles';
import { PARTS_COPY as C } from './parts-copy';
import * as S from './parts-styles';
import { tickLesson, tickModule, type PartLesson, type PartModule } from './source';
import type { CourseParts } from './useCourseParts';

interface ModuleProps {
  parts: CourseParts;
  module: PartModule;
}

function aboutPart({
  hidden,
  canTake,
}: Pick<PartLesson, 'hidden' | 'canTake'>): string | undefined {
  if (!canTake) {
    return C.wholeOnly;
  }
  return hidden ? C.hidden : undefined;
}

/** One module to take as a whole, or some of its lessons. */
function ModulePart({ parts, module }: ModuleProps): JSX.Element {
  const { ticked, setTicked, isBusy } = parts;
  const isWhole = ticked.modules.includes(module.id);
  return (
    <S.Module role="group" aria-label={module.title} data-under={module.isModule || undefined}>
      {module.isModule ? (
        <Checkbox
          label={<b>{module.title}</b>}
          description={module.hidden ? C.hidden : undefined}
          checked={isWhole}
          disabled={isBusy || !module.canTake}
          onChange={(on) => setTicked(tickModule(ticked, module, on))}
        />
      ) : null}
      <S.Lessons>
        {module.lessons.map((lesson) => (
          <li key={lesson.id}>
            <Checkbox
              label={lesson.title}
              description={aboutPart(lesson)}
              checked={isWhole || ticked.lessons.includes(lesson.id)}
              disabled={isBusy || isWhole || !lesson.canTake}
              onChange={(on) => setTicked(tickLesson(ticked, lesson.id, on))}
            />
          </li>
        ))}
      </S.Lessons>
    </S.Module>
  );
}

/** What is in the course that was chosen, or why that is not shown. */
function Contents({ parts }: { parts: CourseParts }): JSX.Element | null {
  const { view } = parts;
  if (view.kind === 'none') {
    return null;
  }
  if (view.kind === 'loading') {
    return <Nothing role="status">{C.loading}</Nothing>;
  }
  if (view.kind === 'failed') {
    const again = (
      <Button size="sm" variant="secondary" onClick={() => void parts.again()}>
        {C.retry}
      </Button>
    );
    return (
      <Notice tone="warning" role="alert" action={again}>
        {C.failed}
      </Notice>
    );
  }
  const modules = view.source.modules.filter(({ lessons }) => lessons.length > 0);
  return modules.length > 0 ? (
    <S.Modules>
      {modules.map((module) => (
        <ModulePart key={module.id} parts={parts} module={module} />
      ))}
    </S.Modules>
  ) : (
    <Nothing>{C.empty}</Nothing>
  );
}

export interface PartsStepProps {
  parts: CourseParts;
  /** Which module single lessons go to, where there is more than one. */
  into: ReactNode;
}

/** Another course to choose, then the modules and lessons to copy from it. */
export function PartsStep({ parts, into }: PartsStepProps): JSX.Element {
  const { picked, pick, isBusy, issue, note, not } = parts;
  return (
    <A.Steps>
      <A.Two>
        <CoursePicker
          label={C.course}
          picked={picked}
          disabled={isBusy}
          distinguishTitles
          not={not ?? undefined}
          onPick={(course) => void pick(course)}
        />
        {into}
      </A.Two>
      <A.Note>{note ? `${C.copies} ${note}` : C.copies}</A.Note>
      <A.Said role="alert">{issue ? <Notice tone="warning">{issue}</Notice> : null}</A.Said>
      <Contents parts={parts} />
    </A.Steps>
  );
}
