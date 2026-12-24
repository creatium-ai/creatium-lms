'use client';

import { CheckIcon } from '@open-lms/maker-ui';
import { useId, type JSX } from 'react';
import type { Course } from '../../../../_api/course-shape';
import { ActionLink } from '../../../_ui/parts';
import type { ModulesView } from '../_modules/load';
import { Curriculum } from '../_outline/Curriculum';
import { EditLink } from '../_outline/details-styles';
import { contentPath, type CourseState } from './model';
import * as S from './panel-styles';
import { partsOf } from './SavedOutline';
import { fileWays } from './ways';

const COPY = { outcomes: 'After this course, people can', curriculum: 'Curriculum' } as const;

function Outcomes({ objectives }: { objectives: readonly string[] }): JSX.Element {
  const id = useId();
  return (
    <S.Outcomes aria-labelledby={id}>
      <S.Title id={id}>{COPY.outcomes}</S.Title>
      <ul>
        {objectives.map((objective, index) => (
          <li key={index}>
            <i>
              <CheckIcon size={14} />
            </i>
            <span>{objective}</span>
          </li>
        ))}
      </ul>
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
 * right of the second. Nothing in it can have the focus, so that goes down the page either way.
 */
export function CoursePanel(props: CoursePanelProps): JSX.Element {
  const { course, state, content, objectives = [] } = props;
  const id = useId();
  const { modules, problem } = partsOf(course, content);
  const files = fileWays(course);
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
