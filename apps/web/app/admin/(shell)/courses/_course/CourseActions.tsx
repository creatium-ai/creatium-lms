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
  onLeaving: (leaving: boolean) => void;
}

type Question = 'unpublish' | DeleteRequest | null;

export function CourseActions(props: CourseActionsProps & { children: ReactNode }): JSX.Element {
  const { course, state, abilities, tools, publishing } = props;
  const router = useRouter();
  const [question, ask] = useState<Question>(null);
  const deleting = useDeleteCourse(course, props.onLeaving);
  const copying = useCopyCourse(course);
  // A changed tool needs a fresh copy. Publishing alone does not change what is copied.
  const changing = useChangeTool(course, props.learners, copying.startAnew);
  const close = () => ask(null);
  const asked = question === 'unpublish' ? null : question;
  // Keep what was shown when the question opened, even if the course is read again.
  const remove = () => ask({ title: course.title, published: deleting.published });
  const audit = () => router.push(auditHref({ ...NO_FILTERS, course: course.id }));
  return (
    <>
      <S.Actions>
        {props.children}
        <CourseMenu
          title={course.title}
          busy={copying.busy}
          manage={abilities.manageCourses}
          onCopy={() => void copying.start()}
          onChangeTool={tools ? changing.open : undefined}
          onUnpublish={state === 'published' ? () => ask('unpublish') : undefined}
          onAudit={abilities.readAudit ? audit : undefined}
          onDelete={remove}
        />
      </S.Actions>
      <Messages data-course-messages>
        <PublishMessage outcome={publishing.outcome} state={state} />
        {tools ? <ToolChanged isDone={changing.isDone} tool={toolNameOf(course, tools)} /> : null}
        <CopyMessage refused={copying.refused} />
        <DeleteMessage refused={deleting.refused} state={state} />
      </Messages>
      {tools ? <ChangeTool view={tools} changing={changing} /> : null}
      <UnpublishQuestion publishing={publishing} open={question === 'unpublish'} close={close} />
      <DeleteCourse asked={asked} deleting={deleting} close={close} />
    </>
  );
}
