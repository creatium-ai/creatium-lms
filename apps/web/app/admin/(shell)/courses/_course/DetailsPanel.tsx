'use client';

import { Fragment, type JSX, type ReactNode } from 'react';
import type { Course } from '../../../../_api/course-shape';
import { STATE_COPY } from '../_copy/courses';
import type { ModulesView } from '../_modules/load';
import type { ToolChoicesView } from '../_tool/load';
import { TOOL_COPY } from '../_tool/tool-copy';
import { toolNameOf } from '../_tool/tool-name';
import { DETAILS_COPY, factsOf } from '../_outline/DetailsCard';
import { Rows } from '../_outline/details-styles';
import { editPath, type CourseState } from './model';
import * as S from './panel-styles';
import { partsOf } from './SavedOutline';

export interface DetailsPanelProps {
  course: Course;
  state: CourseState;
  content: ModulesView;
  canEdit: boolean;
  /** What the course may read about a learner. */
  mayRead?: ReactNode;
  /** What the people in it are told. */
  announcements?: ReactNode;
  /** Whether they can write to each other. */
  discussion?: ReactNode;
  /** The words it explains. */
  glossary?: ReactNode;
  /** The page its authors write together. */
  wiki?: ReactNode;
  certificates?: ReactNode;
  /** Whether the course gives a grade, for someone who may change it. */
  grades?: ReactNode;
  /** Which skills finishing it is shown for. */
  skills?: ReactNode;
  /** What the course asks once it is finished. */
  feedback?: ReactNode;
  /** Only present for authors with catalog settings access. */
  catalog?: ReactNode;
  /** What a course that opens an outside tool can open instead. */
  tools?: ToolChoicesView;
  /** Which groups and teams get it. Left out for someone who may not change that. */
  assigned?: ReactNode;
}

/** What the page loads for someone who may change the course, and shows as it is. */
export type AuthorCards = Pick<
  DetailsPanelProps,
  | 'catalog'
  | 'announcements'
  | 'discussion'
  | 'glossary'
  | 'wiki'
  | 'certificates'
  | 'grades'
  | 'skills'
>;

/**
 * In the order of the page. Each has a place of its own: several of them are keyed by the course,
 * and side by side React would leave dead copies of them behind when the page is read again.
 */
const AUTHOR_CARDS = [
  'announcements',
  'discussion',
  'glossary',
  'wiki',
  'certificates',
  'grades',
  'skills',
] as const satisfies readonly (keyof AuthorCards)[];

function Facts({
  course,
  state,
  content,
  tool,
}: Pick<DetailsPanelProps, 'course' | 'state' | 'content'> & { tool?: string }): JSX.Element {
  const rows = [
    ...(course.category === null ? [] : [['Category', course.category]]),
    ...(tool === undefined ? [] : [[TOOL_COPY.tool, tool]]),
    ...factsOf({ ...partsOf(course, content), status: STATE_COPY[state].label }),
  ];
  return (
    <Rows>
      {rows.map(([term, value]) => (
        <div key={term}>
          <dt>{term}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </Rows>
  );
}

/** The facts about a course with the ways to change them, and who gets it. */
export function DetailsPanel(props: DetailsPanelProps): JSX.Element {
  const { course, state, content, mayRead, feedback, assigned } = props;
  const tool = toolNameOf(course, props.tools);
  return (
    <S.Columns data-both={Boolean(assigned) || undefined}>
      <S.Stack>
        <S.PanelCard role="group" aria-label={DETAILS_COPY.label}>
          <S.Head>
            <S.CardTitle>{DETAILS_COPY.label}</S.CardTitle>
            {props.canEdit ? (
              <S.EditDetails href={editPath(course.id)} aria-label="Edit details">
                Edit
              </S.EditDetails>
            ) : null}
          </S.Head>
          <S.About>{course.description?.trim() || DETAILS_COPY.none}</S.About>
          <Facts {...{ course, state, content, tool }} />
        </S.PanelCard>
        {AUTHOR_CARDS.map((card) => (
          <Fragment key={card}>{props[card]}</Fragment>
        ))}
        {feedback}
        {mayRead}
        {props.catalog}
      </S.Stack>
      {assigned}
    </S.Columns>
  );
}
