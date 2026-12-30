'use client';

import { Breadcrumbs, PageHeader } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import { ShellLink, VisuallyHidden } from '../../../_ui/parts';
import { NEW_COURSE } from '../_copy/courses';
import { FILE_COPY as C } from '../_copy/course-file';
import { Page } from '../_form/styles';
import { LeaveQuestion } from '../_leave/LeaveQuestion';
import { ADD_PATH, COURSES_PATH } from '../_list/list-state';
import { Choosing, Refused, saidOf } from '../_package/Choosing';
import { PACKAGE_COPY } from '../_package/package-copy';
import { useUpload } from '../_package/useUpload';
import { Working } from '../_package/Working';
import { useScreenOn } from '../_upload/browser';
import { fileKeys } from './keys';
import { Made } from './Made';
import { runCourseFile, type FileDone } from './run';
import { sendCourseFile } from './send';

const TRAIL = [
  { label: 'Courses', href: COURSES_PATH },
  { label: NEW_COURSE, href: ADD_PATH },
  { label: C.title },
];

/** Makes a draft from the file of a course. */
export function CourseFileScreen(): JSX.Element {
  const [keys] = useState(fileKeys);
  const { stage, refused, said, choose, forget, retry, cancel } = useUpload<FileDone>((run) =>
    runCourseFile({ ...run, send: sendCourseFile, keys }),
  );
  const during = stage.kind === 'sending' || stage.kind === 'checking' ? stage.kind : null;
  useScreenOn(during !== null);
  return (
    <Page>
      <PageHeader
        title={C.title}
        description={stage.kind === 'done' ? undefined : C.lead}
        breadcrumbs={<Breadcrumbs items={TRAIL} linkComponent={ShellLink} />}
      />
      {refused ? <Refused {...refused} /> : null}
      {stage.kind === 'choosing' ? (
        <Choosing {...C} onChoose={choose} onWrong={forget} takeFocus={said !== ''} />
      ) : null}
      {stage.kind === 'done' ? <Made {...stage.made} /> : null}
      {stage.kind === 'choosing' || stage.kind === 'done' ? null : (
        <Working stage={stage} onRetry={retry} onCancel={cancel} checking={C.checking} />
      )}
      <VisuallyHidden role="status">{saidOf(stage, said, C.checking.title)}</VisuallyHidden>
      {during ? (
        <LeaveQuestion
          {...C.leaving[during]}
          confirmLabel={PACKAGE_COPY.leave}
          cancelLabel={PACKAGE_COPY.stay}
        />
      ) : null}
    </Page>
  );
}
