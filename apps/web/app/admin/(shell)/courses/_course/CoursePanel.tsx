'use client';

import { CheckIcon } from '@open-lms/maker-ui';
import { useId, useState, type JSX } from 'react';
import type { Course } from '../../../../_api/course-shape';
import { ActionLink } from '../../../_ui/parts';
import type { ModulesView } from '../_modules/load';
import { Curriculum } from '../_outline/Curriculum';
import { EditLink } from '../_outline/details-styles';
import { useTakesPackages } from '../_package/PackagesStatus';
import type { ConnectOffer } from '../../../../_mcp/offer';
import type { RemovedView } from '../_removed/load';
import { RemovedLessons } from '../_removed/RemovedLessons';
import { EditWithAssistant } from './EditWithAssistant';
import { contentPath, type CourseState } from './model';
import * as S from './panel-styles';
import { contentsOf, partsOf } from './SavedOutline';
import { fileWays } from './ways';

const COPY = {
  outcomes: 'After this course, people can',
  all: 'Show all',
  fewer: 'Show fewer',
  curriculum: 'Curriculum',
} as const;
/** How many the card shows before "Show all", so that it stays short. */
const FIRST = 3;

function Outcomes({ objectives }: { objectives: readonly string[] }): JSX.Element {
  const id = useId();
  const [all, setAll] = useState(false);
  return (
    <S.Outcomes aria-labelledby={id}>
      <S.Title id={id}>{COPY.outcomes}</S.Title>
      <ul id={`${id}-list`}>
        {objectives.map((objective, index) => (
          <li key={index} data-more={(!all && index >= FIRST) || undefined}>
            <i>
              <CheckIcon size={14} />
            </i>
            <span>{objective}</span>
          </li>
        ))}
      </ul>
      {objectives.length > FIRST ? (
        <S.ShowAll
          type="button"
          aria-expanded={all}
          aria-controls={`${id}-list`}
          onClick={() => setAll(!all)}
        >
          {all ? COPY.fewer : COPY.all}
        </S.ShowAll>
      ) : null}
    </S.Outcomes>
  );
}

export interface CoursePanelProps {
  course: Course;
  state: CourseState;
  content: ModulesView;
  /** What people can do after the course. Without any, the curriculum has the whole width. */
  objectives?: readonly string[];
  /** Those that can change the course too. Null or left out where there are none. */
  assistants?: ConnectOffer | null;
  /** What was taken out of it and can come back. Null or left out where that is not known. */
  removed?: RemovedView | null;
}

/** The ways to change what the course is made of. */
function Ways(props: CoursePanelProps): JSX.Element | null {
  const { course, state, content, assistants, removed } = props;
  const lessons = contentsOf(content)?.length ?? 0;
  // An empty course already has "Add content" at the top, which goes to the same page.
  const isEmpty = state === 'no_content';
  if (isEmpty && !removed?.lessons.length) {
    return null;
  }
  return (
    <S.Ways>
      {assistants && !isEmpty ? (
        <EditWithAssistant {...assistants} title={course.title} lessons={lessons} />
      ) : null}
      {removed ? (
        <RemovedLessons courseId={course.id} isLive={course.published} view={removed} />
      ) : null}
      {isEmpty ? null : <EditLink href={contentPath(course.id)}>Edit content</EditLink>}
    </S.Ways>
  );
}

/**
 * What people get out of the course, then what it is made of. A wide screen draws the first at the
 * right of the second. Nothing in it can have the focus there, so that goes down the page either way.
 */
export function CoursePanel(props: CoursePanelProps): JSX.Element {
  const { course, content, objectives = [] } = props;
  const id = useId();
  const { modules, problem } = partsOf(course, content);
  const files = fileWays(course, useTakesPackages());
  const canChange = content.kind === 'modules' && content.modules.canChange;
  return (
    <S.Columns data-outcomes={objectives.length > 0 || undefined}>
      {objectives.length > 0 ? <Outcomes objectives={objectives} /> : null}
      <S.CurriculumPart>
        <S.Head>
          <S.Title id={id}>{COPY.curriculum}</S.Title>
          {canChange ? <Ways {...props} /> : null}
        </S.Head>
        <Curriculum modules={modules} labelledBy={id} problem={problem} look="rows" />
        {files.length > 0 ? (
          <S.Files>
            {files.map(({ label, href }) => (
              <ActionLink key={href} href={href}>
                {label}
              </ActionLink>
            ))}
          </S.Files>
        ) : null}
      </S.CurriculumPart>
    </S.Columns>
  );
}
