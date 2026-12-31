'use client';

import { Notice } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { ActionLink } from '../../../_ui/parts';
import { STATE_COPY } from '../_copy/courses';
import { ChangedMeanwhile } from '../_form/ChangedMeanwhile';
import { COURSES_PATH } from '../_list/list-state';
import { mergedText } from '../_modules/content-copy';
import { Alert } from '../_modules/content-styles';
import { useAlertFocus } from '../_modules/useAlertFocus';
import { maybeSaved, NEW_COPY as C, saveFailed } from './new-copy';
import type { SaveProblem } from './useSaveCourse';

function PublishedHeading(): JSX.Element {
  return (
    <>
      <b role="heading" aria-level={2}>
        {STATE_COPY.published.label}
      </b>
      <br />
    </>
  );
}

function NotSaved({ failed, published }: { failed: SaveProblem; published: boolean }): JSX.Element {
  const status = published ? <PublishedHeading /> : null;
  if (failed.kind === 'merged') {
    return (
      <Notice tone="warning">
        {status}
        {mergedText(failed.clashes)}
      </Notice>
    );
  }
  if (failed.kind === 'met') {
    return (
      <Notice tone="warning">
        {status}
        <ChangedMeanwhile
          theirs={failed.theirs}
          isNew
          lead={failed.published ? C.publishedSinceAdded : undefined}
        />
      </Notice>
    );
  }
  const look = maybeSaved(failed) ? (
    <ActionLink href={COURSES_PATH} target="_blank">
      {C.openCourses}
    </ActionLink>
  ) : undefined;
  return (
    <Notice tone="warning" action={look}>
      {status}
      {saveFailed(failed)}
    </Notice>
  );
}

/** Why the course was not saved, or what of it was, with a way to look. */
export function SaveAlert({
  failed,
  published = false,
}: {
  failed: SaveProblem | null;
  published?: boolean;
}): JSX.Element {
  const alert = useAlertFocus(failed);
  return (
    <Alert role="alert" ref={alert} tabIndex={-1}>
      {failed ? <NotSaved failed={failed} published={published} /> : null}
    </Alert>
  );
}
