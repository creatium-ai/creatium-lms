'use client';

import type { JSX, ReactNode } from 'react';
import type { Course } from '../../../../_api/course-shape';
import { auditHref, NO_FILTERS } from '../../settings/audit-log/_state/address';
import { STATE_COPY } from '../_copy/courses';
import type { ModulesView } from '../_modules/load';
import { ChangeTool, ToolChanged } from '../_tool/ChangeTool';
import type { ToolChoicesView } from '../_tool/load';
import { TOOL_COPY } from '../_tool/tool-copy';
import { toolNameOf } from '../_tool/tool-name';
import { useChangeTool, type Learners } from '../_tool/useChangeTool';
import { DETAILS_COPY, factsOf } from '../_outline/DetailsCard';
import { EditLink, Rows } from '../_outline/details-styles';
import type { Abilities } from './abilities';
import { CopyCourse, CopyMessage } from './CopyCourse';
import { DeleteCourse, DeleteMessage } from './DeleteCourse';
import { editPath, type CourseState } from './model';
import * as S from './panel-styles';
import { PublishControl, PublishMessage } from './PublishControl';
import { partsOf } from './SavedOutline';
import { Messages } from './styles';
import { useCopyCourse } from './useCopyCourse';
import { useDeleteCourse } from './useDeleteCourse';
import type { Publishing } from './usePublish';

export interface DetailsPanelProps {
  course: Course;
  state: CourseState;
  content: ModulesView;
  publishing: Publishing;
  abilities: Pick<Abilities, 'readAudit'>;
  /** Told that the course is being deleted, and when it was not. */
  onLeaving: (leaving: boolean) => void;
  /** What the course may read about a learner. */
  mayRead?: ReactNode;
  /** What the course asks once it is finished. */
  feedback?: ReactNode;
  /** Only present for authors with catalog settings access. */
  catalog?: ReactNode;
  /** What a course that opens an outside tool can open instead. */
  tools?: ToolChoicesView;
  learners?: Learners;
  /** Which groups and teams get it. Left out for someone who may not change that. */
  assigned?: ReactNode;
}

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

function DetailsHeading({ course, abilities }: Pick<DetailsPanelProps, 'course' | 'abilities'>) {
  const audit = abilities.readAudit ? auditHref({ ...NO_FILTERS, course: course.id }) : null;
  return (
    <S.Head>
      <S.CardTitle>{DETAILS_COPY.label}</S.CardTitle>
      {audit ? <EditLink href={audit}>Audit log</EditLink> : null}
    </S.Head>
  );
}

/** The facts about a course with the ways to change them, and who gets it. */
export function DetailsPanel(props: DetailsPanelProps): JSX.Element {
  const { course, state, content, publishing, mayRead, feedback, assigned } = props;
  const deleting = useDeleteCourse(course, props.onLeaving);
  const copying = useCopyCourse(course);
  // Not for publishing: a copy is a draft either way.
  const changing = useChangeTool(course, props.learners, copying.startAnew);
  const tool = toolNameOf(course, props.tools);
  return (
    <S.Columns data-both={Boolean(assigned) || undefined}>
      <S.Stack>
        <S.PanelCard role="group" aria-label={DETAILS_COPY.label}>
          <DetailsHeading course={course} abilities={props.abilities} />
          <S.About>{course.description?.trim() || DETAILS_COPY.none}</S.About>
          <Facts {...{ course, state, content, tool }} />
          <S.Changes>
            <EditLink href={editPath(course.id)}>Edit details</EditLink>
            <CopyCourse copying={copying} />
            {props.tools ? <ChangeTool view={props.tools} changing={changing} /> : null}
            {state === 'published' ? (
              <PublishControl id={course.id} state={state} publishing={publishing} />
            ) : null}
            <DeleteCourse title={course.title} deleting={deleting} />
          </S.Changes>
          {/* Beside the button that was pressed: the top of the page can be out of sight. */}
          <Messages>
            <PublishMessage outcome={publishing.outcome} state={state} />
            {props.tools ? <ToolChanged isDone={changing.isDone} tool={tool} /> : null}
            <CopyMessage refused={copying.refused} />
            <DeleteMessage refused={deleting.refused} state={state} />
          </Messages>
        </S.PanelCard>
        {feedback}
        {mayRead}
        {props.catalog}
      </S.Stack>
      {assigned}
    </S.Columns>
  );
}
