'use client';

import { Breadcrumbs, PageHeader } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { ShellLink, VisuallyHidden } from '../../../_ui/parts';
import { NEW_COURSE } from '../_copy/courses';
import { FILE_COPY as C } from '../_copy/course-file';
import { Page } from '../_form/styles';
import { LeaveQuestion } from '../_leave/LeaveQuestion';
import { ADD_PATH, COURSES_PATH } from '../_list/list-state';
import { Choosing, Refused, saidOf } from '../_package/Choosing';
import { PACKAGE_COPY } from '../_package/package-copy';
import { Working } from '../_package/Working';
import { useScreenOn } from '../_upload/browser';
import { Made } from './Made';
import { Ready } from './Ready';
import { useCourseFile } from './useCourseFile';

const TRAIL = [
  { label: 'Courses', href: COURSES_PATH },
  { label: NEW_COURSE, href: ADD_PATH },
  { label: C.title },
];

/** The one thing there is to do or to wait for now. */
function Now({ upload }: { upload: ReturnType<typeof useCourseFile> }): JSX.Element {
  const { stage, said, words, choose, makeOf, forget, retry, cancel, again } = upload;
  switch (stage.kind) {
    case 'choosing':
      return <Choosing {...C} onChoose={choose} onWrong={forget} takeFocus={said !== ''} />;
    case 'ready':
      return <Ready {...stage} onMake={() => makeOf(stage.file)} onAnother={again} />;
    case 'done':
      return <Made {...stage.made} />;
    default:
      return <Working stage={stage} onRetry={retry} onCancel={cancel} checking={words.checking} />;
  }
}

/** Shows what is in the file of a course, and makes a draft from it. */
export function CourseFileScreen(): JSX.Element {
  const upload = useCourseFile();
  const { stage, refused, said, words } = upload;
  const during = stage.kind === 'sending' || stage.kind === 'checking' ? stage.kind : null;
  const isOver = stage.kind === 'done' || stage.kind === 'ready';
  useScreenOn(during !== null);
  return (
    <Page>
      <PageHeader
        title={C.title}
        description={isOver ? undefined : C.lead}
        breadcrumbs={<Breadcrumbs items={TRAIL} linkComponent={ShellLink} />}
      />
      {refused ? <Refused {...refused} /> : null}
      <Now upload={upload} />
      <VisuallyHidden role="status">{saidOf(stage, said, words.checking.title)}</VisuallyHidden>
      {during ? (
        <LeaveQuestion
          {...words.leaving[during]}
          confirmLabel={PACKAGE_COPY.leave}
          cancelLabel={PACKAGE_COPY.stay}
        />
      ) : null}
    </Page>
  );
}
