'use client';

import { ConfirmDialog, Notice } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import type { Course } from '../../../../_api/course-shape';
import { leaveFor } from '../../../../_lms/leave';
import { DOWNLOAD_COPY as C } from '../_copy/course-file';
import { Reasons } from '../_package/styles';
import { filePath } from './model';
import * as S from './panel-styles';

export interface Downloading {
  asking: boolean;
  started: boolean;
  ask: (asking: boolean) => void;
  start: () => void;
}

/** A page of its own is asked for, so the browser shows how far a large file is, and keeps it. */
export function useDownloadCourse(id: string): Downloading {
  const [asking, ask] = useState(false);
  const [started, setStarted] = useState(false);
  const start = () => {
    ask(false);
    setStarted(true);
    leaveFor(filePath(id));
  };
  return { asking, started, ask, start };
}

/** Saves the course as a file, after saying what is in it: an address can have a key in it. */
export function DownloadCourse({
  course,
  downloading,
}: {
  course: Pick<Course, 'title'>;
  downloading: Downloading;
}): JSX.Element {
  const { asking, ask, start } = downloading;
  return (
    <>
      <S.CopyButton variant="tertiary" onClick={() => ask(true)}>
        {C.action}
      </S.CopyButton>
      <ConfirmDialog
        open={asking}
        onClose={() => ask(false)}
        onConfirm={start}
        title={C.title(course.title)}
        message={C.body}
        confirmLabel={C.confirm}
        phone="sheet"
      >
        <Reasons>
          {C.points.map((point) => (
            <li key={point}>{point}</li>
          ))}
        </Reasons>
      </ConfirmDialog>
    </>
  );
}

/** The browser says the rest: how far it is, and where the file went. */
export const DownloadMessage = ({ started }: Pick<Downloading, 'started'>): JSX.Element | null =>
  started ? (
    <div role="status">
      <Notice tone="info">{C.started}</Notice>
    </div>
  ) : null;
