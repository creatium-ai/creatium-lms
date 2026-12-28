'use client';

import type { CaptionsList } from '@open-lms/contracts';
import { Breadcrumbs, PageHeader } from '@open-lms/maker-ui';
import { useEffect, useRef, type JSX } from 'react';
import { ShellLink } from '../../../_ui/parts';
import { coursePath } from '../_course/model';
import { ChangeMessage, SectionProblem } from '../_course/section-parts';
import { Page } from '../_form/styles';
import { COURSES_PATH } from '../_list/list-state';
import { AddCaptions } from './AddCaptions';
import { CAPTIONS_COPY as C } from './captions-copy';
import { CaptionsRows } from './CaptionsRows';
import { useCaptions } from './useCaptions';

/** The captions of one uploaded video. It knows the file only, so any page can show it. */
export function VideoCaptions(props: { videoId: string; captions: CaptionsList }): JSX.Element {
  const desk = useCaptions(props.videoId, props.captions);
  const feedback = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (desk.message) {
      feedback.current?.focus({ preventScroll: true });
      feedback.current?.scrollIntoView?.({ block: 'nearest' });
    }
  }, [desk.message]);
  return (
    <>
      <div ref={feedback} tabIndex={-1}>
        <ChangeMessage message={desk.message} />
      </div>
      <AddCaptions desk={desk} />
      <CaptionsRows desk={desk} />
    </>
  );
}

export interface CaptionsScreenProps {
  course: { id: string; title: string };
  videoId: string;
  /** Null when they could not be read. */
  captions: CaptionsList | null;
}

export function CaptionsScreen({ course, videoId, captions }: CaptionsScreenProps): JSX.Element {
  const trail = [
    { label: 'Courses', href: COURSES_PATH },
    { label: course.title, href: coursePath(course.id) },
    { label: C.title },
  ];
  return (
    <Page>
      <PageHeader
        title={C.title}
        description={C.shared}
        breadcrumbs={<Breadcrumbs items={trail} linkComponent={ShellLink} />}
      />
      {captions === null ? (
        <SectionProblem text={C.unread} />
      ) : (
        // Another video starts anew: nothing chosen or asked for the one before goes to it.
        <VideoCaptions key={videoId} videoId={videoId} captions={captions} />
      )}
    </Page>
  );
}
