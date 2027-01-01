'use client';

import { useRouter } from 'next/navigation';
import { useState, type JSX, type ReactNode } from 'react';
import type { Course } from '../../../../_api/course-shape';
import { auditHref, NO_FILTERS } from '../../settings/audit-log/_state/address';
import { ChangeTool, ToolChanged } from '../_tool/ChangeTool';
import type { ToolChoicesView } from '../_tool/load';
import { toolNameOf } from '../_tool/tool-name';
import { useChangeTool, type Learners } from '../_tool/useChangeTool';
import type { Abilities } from './abilities';
import { CourseMenu } from './CourseMenu';
import { CopyMessage } from './CopyCourse';
import { DeleteCourse, DeleteMessage, type DeleteRequest } from './DeleteCourse';
import { DownloadCourse, DownloadMessage, useDownloadCourse } from './DownloadCourse';
import * as S from './hero-styles';
import type { CourseState } from './model';
import { PublishMessage, UnpublishQuestion } from './PublishControl';
import { Messages } from './styles';
import { useCopyCourse } from './useCopyCourse';
import { useDeleteCourse } from './useDeleteCourse';
import type { Publishing } from './usePublish';

export interface CourseActionsProps {
  course: Course;
  state: CourseState;
  abilities: Abilities;
  publishing: Publishing;
  tools?: ToolChoicesView;
  learners: Learners;
  /** It has a classroom session, where people may be signed up for a date. */
  hasSessions?: boolean;
  onLeaving: (leaving: boolean) => void;
}

type Question = 'unpublish' | DeleteRequest | null;

function useCourseQuestion({ course, hasSessions }: CourseActionsProps, published: boolean) {
  const { id, title } = course;
  const sessionsOf = hasSessions ? id : undefined;
  const [question, ask] = useState<Question>(null);
  const close = () => ask(null);
  // Keep what was shown when the question opened, even if the course is read again.
  return {
    unpublishDialog: { open: question === 'unpublish', close, sessionsOf },
    deleting: question === 'unpublish' ? null : question,
    close,
    unpublish: () => ask('unpublish'),
    remove: () => ask({ title, published }),
  };
}

export function CourseActions(props: CourseActionsProps & { children: ReactNode }): JSX.Element {
  const { course, state, abilities, tools, publishing } = props;
  const manage = abilities.manageCourses;
  const router = useRouter();
  const deleting = useDeleteCourse(course, props.onLeaving);
  const question = useCourseQuestion(props, deleting.published);
  const copying = useCopyCourse(course);
  const downloading = useDownloadCourse(course.id);
  // A changed tool needs a fresh copy. Publishing alone does not change what is copied.
  const changing = useChangeTool(course, props.learners, copying.startAnew);
  const audit = () => router.push(auditHref({ ...NO_FILTERS, course: course.id }));
  return (
    <>
      <S.Actions>
        {props.children}
        <CourseMenu
          title={course.title}
          busy={copying.busy}
          manage={manage}
          onCopy={() => void copying.start()}
          onDownload={() => downloading.ask(true)}
          onChangeTool={tools ? changing.open : undefined}
          onUnpublish={state === 'published' ? question.unpublish : undefined}
          onAudit={abilities.readAudit ? audit : undefined}
          onDelete={question.remove}
        />
      </S.Actions>
      <Messages data-course-messages>
        <PublishMessage outcome={publishing.outcome} state={state} />
        {tools ? <ToolChanged isDone={changing.isDone} tool={toolNameOf(course, tools)} /> : null}
        <CopyMessage refused={copying.refused} />
        <DownloadMessage started={downloading.started} />
        <DeleteMessage refused={deleting.refused} state={state} />
      </Messages>
      {tools ? <ChangeTool view={tools} changing={changing} /> : null}
      <UnpublishQuestion publishing={publishing} {...question.unpublishDialog} />
      <DeleteCourse asked={question.deleting} deleting={deleting} close={question.close} />
      {manage ? <DownloadCourse course={course} downloading={downloading} /> : null}
    </>
  );
}
