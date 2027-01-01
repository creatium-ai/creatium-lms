'use client';

import { Breadcrumbs, Notice, PageHeader } from '@open-lms/maker-ui';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type JSX } from 'react';
import { refreshAfterChange } from '../../../../_update/old-page';
import { isPackageKind } from '../../../../_api/package-kind';
import { ShellLink, VisuallyHidden } from '../../../_ui/parts';
import { coursePath } from '../_course/model';
import { readStored } from '../_modules/read-stored';
import { Page } from '../_form/styles';
import { LeaveQuestion } from '../_leave/LeaveQuestion';
import { COURSES_PATH } from '../_list/list-state';
import { useScreenOn } from '../_upload/browser';
import { Added } from './Added';
import { Choosing, Refused, saidOf } from './Choosing';
import { foundIn } from './found';
import { PACKAGE_COPY as C } from './package-copy';
import { PackagesOff } from './PackagesOff';
import { useTakesPackages } from './PackagesStatus';
import { PackageUnread } from './PackageUnread';
import { ReplacedMeanwhile } from './ReplacedMeanwhile';
import type { PackageUse } from './run';
import { useReplacing, type Replacing } from './useReplacing';
import { Working } from './Working';

export interface PackageScreenProps {
  course: {
    id: string;
    title: string;
    published: boolean;
    has: PackageUse['has'];
    /** The id of the package it plays, null for none. Left out when that is not known. */
    shown?: string | null;
  };
  /** What the course has now could not be read. */
  isUnread?: boolean;
}

type CourseProps = Pick<PackageScreenProps, 'course'>;

/** What the course opens now, when that is something else than a package. */
function replacedBy(has: PackageUse['has']): string | null {
  if (has === 'nothing' || isPackageKind(has)) {
    return null;
  }
  if (has === 'link') {
    return C.overLink;
  }
  return has === 'video' ? C.overVideo : C.overOther;
}

function Header({ course, isOff }: CourseProps & { isOff?: boolean }): JSX.Element {
  const isReplacing = isPackageKind(course.has);
  const title = isReplacing ? C.replace : C.upload;
  const trail = [
    { label: 'Courses', href: COURSES_PATH },
    { label: course.title, href: coursePath(course.id) },
    { label: title },
  ];
  return (
    <PageHeader
      title={title}
      description={isReplacing || isOff ? undefined : C.lead}
      breadcrumbs={<Breadcrumbs items={trail} linkComponent={ShellLink} />}
    />
  );
}

/** What the upload will change, for as long as that is still ahead. */
function Ahead({ course }: CourseProps): JSX.Element {
  const replaced = replacedBy(course.has);
  const effects = [
    ...(isPackageKind(course.has) ? [C.replaceLead] : []),
    ...(course.published ? [C.published] : []),
  ];
  return (
    <>
      {replaced ? <Notice tone="warning">{replaced}</Notice> : null}
      {effects.length > 0 ? <Notice tone="info">{effects.join(' ')}</Notice> : null}
    </>
  );
}

function NotAdded({ refused, replaced }: Pick<Replacing, 'refused' | 'replaced'>) {
  if (replaced) {
    return <ReplacedMeanwhile {...replaced} gone={C.replaced.goneCourse} />;
  }
  return refused ? <Refused {...refused} /> : null;
}

/** Pages kept for Back were made before the package was in the course, so they are dropped. */
function useFreshPages(isDone: boolean): void {
  const router = useRouter();
  useEffect(() => {
    if (isDone) {
      refreshAfterChange(router);
    }
  }, [isDone, router]);
}

function PackageUploadScreen(props: CourseProps): JSX.Element {
  // As it was on arrival: the page goes on saying what was done, not what could be done next.
  const [course] = useState(props.course);
  const { id, has, shown } = course;
  const { stage, refused, replaced, said, choose, forget, retry, cancel } = useReplacing(
    { has, into: 'course', target: () => Promise.resolve({ courseId: id }) },
    { shown, look: async () => foundIn(await readStored(id), 'course', id) },
  );
  const during = stage.kind === 'sending' || stage.kind === 'checking' ? stage.kind : null;
  useScreenOn(during !== null);
  useFreshPages(stage.kind === 'done');
  const isWorking = stage.kind !== 'choosing' && stage.kind !== 'done';
  return (
    <Page>
      <Header course={course} />
      {stage.kind === 'done' ? null : <Ahead course={course} />}
      <NotAdded refused={refused} replaced={replaced} />
      {stage.kind === 'choosing' ? (
        <Choosing onChoose={choose} onWrong={forget} takeFocus={said !== ''} />
      ) : null}
      {isWorking ? <Working stage={stage} onRetry={retry} onCancel={cancel} /> : null}
      {stage.kind === 'done' ? <Added added={stage.added} /> : null}
      <VisuallyHidden role="status">{saidOf(stage, said)}</VisuallyHidden>
      {during ? (
        <LeaveQuestion {...C.leaving[during]} confirmLabel={C.leave} cancelLabel={C.stay} />
      ) : null}
    </Page>
  );
}

/** Once the course was read, a later read that fails takes no upload away. */
function useWasRead(isUnread: boolean): boolean {
  const [wasRead, setWasRead] = useState(!isUnread);
  if (!isUnread && !wasRead) {
    setWasRead(true);
  }
  return wasRead;
}

/** Uploads a SCORM, cmi5 or H5P package into a course, or a new one in place of the one it has. */
export function PackageScreen({ course, isUnread = false }: PackageScreenProps): JSX.Element {
  const takesPackages = useTakesPackages();
  if (useWasRead(isUnread) && takesPackages) {
    return <PackageUploadScreen course={course} />;
  }
  return (
    <Page>
      <Header course={course} isOff />
      {takesPackages ? (
        <PackageUnread />
      ) : (
        <PackagesOff href={coursePath(course.id)} label={C.toCourse} />
      )}
    </Page>
  );
}
