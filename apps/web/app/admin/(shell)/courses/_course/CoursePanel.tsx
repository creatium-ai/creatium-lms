'use client';

import { CheckIcon } from '@open-lms/maker-ui';
import { useId, useState, type JSX } from 'react';
import type { Course } from '../../../../_api/course-shape';
import { ActionLink } from '../../../_ui/parts';
import type { ModulesView } from '../_modules/load';
import { Curriculum } from '../_outline/Curriculum';
import { EditLink } from '../_outline/details-styles';
import { useTakesPackages } from '../_package/PackagesStatus';
import { contentPath, type CourseState } from './model';
import * as S from './panel-styles';
import { partsOf } from './SavedOutline';
import { fileWays } from './ways';

const COPY = {
  outcomes: 'After this course, people can',
  all: 'Show all',
  fewer: 'Show fewer',
  curriculum: 'Curriculum',
} as const;
/** How many a phone shows before "Show all". A wider screen has room for every one. */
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
}

/**
 * What people get out of the course, then what it is made of. A wide screen draws the first at the
 * right of the second. Nothing in it can have the focus there, so that goes down the page either way.
 */
export function CoursePanel(props: CoursePanelProps): JSX.Element {
  const { course, state, content, objectives = [] } = props;
  const id = useId();
  const { modules, problem } = partsOf(course, content);
  const files = fileWays(course, useTakesPackages());
  // An empty course already has "Add content" at the top, which goes to the same page.
  const canChange =
    content.kind === 'modules' && content.modules.canChange && state !== 'no_content';
  return (
    <S.Columns data-outcomes={objectives.length > 0 || undefined}>
      {objectives.length > 0 ? <Outcomes objectives={objectives} /> : null}
      <S.CurriculumPart>
        <S.Head>
          <S.Title id={id}>{COPY.curriculum}</S.Title>
          {canChange ? <EditLink href={contentPath(course.id)}>Edit content</EditLink> : null}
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
