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
import {
  DownloadCourse,
  DownloadMessage,
  useDownloadCourse,
  type Downloading,
} from './DownloadCourse';
import * as S from './hero-styles';
import type { CourseState } from './model';
import { PublishMessage, UnpublishQuestion } from './PublishControl';
import { StartAgain } from './StartAgain';
import { Messages } from './styles';
import { useCopyCourse, type Copying } from './useCopyCourse';
import { useDeleteCourse } from './useDeleteCourse';
import { useStartAgain } from './useStartAgain';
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

interface OutcomesProps extends CourseActionsProps {
  changing: ReturnType<typeof useChangeTool>;
  copying: Copying;
  downloading: Downloading;
  deleting: ReturnType<typeof useDeleteCourse>;
}

/** What came of the last thing that was pressed. */
function Outcomes(props: OutcomesProps): JSX.Element {
  const { course, state, tools, publishing, changing } = props;
  return (
    <Messages data-course-messages>
      <PublishMessage outcome={publishing.outcome} state={state} />
      {tools ? <ToolChanged isDone={changing.isDone} tool={toolNameOf(course, tools)} /> : null}
      <CopyMessage refused={props.copying.refused} />
      <DownloadMessage started={props.downloading.started} />
      <DeleteMessage refused={props.deleting.refused} state={state} />
    </Messages>
  );
}

export function CourseActions(props: CourseActionsProps & { children: ReactNode }): JSX.Element {
  const { course, state, abilities, tools, publishing } = props;
  const manage = abilities.manageCourses;
  const router = useRouter();
  const deleting = useDeleteCourse(course, props.onLeaving);
  const question = useCourseQuestion(props, deleting.published);
  const copying = useCopyCourse(course);
  const again = useStartAgain(props, copying);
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
          busy={copying.busy || again.looking}
          manage={manage}
          onCopy={() => void copying.start()}
          onStartAgain={again.ask}
          onDownload={() => downloading.ask(true)}
          onChangeTool={tools ? changing.open : undefined}
          onUnpublish={state === 'published' ? question.unpublish : undefined}
          onAudit={abilities.readAudit ? audit : undefined}
          onDelete={question.remove}
        />
      </S.Actions>
      <Outcomes {...props} {...{ changing, copying, downloading, deleting }} />
      {tools ? <ChangeTool view={tools} changing={changing} /> : null}
      <UnpublishQuestion publishing={publishing} {...question.unpublishDialog} />
      <DeleteCourse asked={question.deleting} deleting={deleting} close={question.close} />
      <StartAgain again={again} />
      {manage ? <DownloadCourse course={course} downloading={downloading} /> : null}
    </>
  );
}
