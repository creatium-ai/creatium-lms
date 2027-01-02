'use client';

import type { LessonFile } from '@open-lms/contracts';
import { Button, DownloadIcon, formatBytes, Notice } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { FILE_LABEL } from '../../_api/lesson-file';
import { VisuallyHidden } from '../../admin/_ui/parts';
import { Stage } from '../_practice/Practice.styles';
import { Actions } from './CourseView.styles';
import { FileFinish } from './FileFinish';
import { About, Files, Name } from './FolderPlayer.styles';
import { Under } from './look';
import type { LivePlayable } from './use-course';
import { PDF, useFileOpening, type OpenedFile } from './use-file-opening';

/** One file: its name, what it is, and the way to it. */
function FileRow(props: OpenedFile): JSX.Element {
  const { file } = props;
  const isPdf = file.contentType === PDF;
  const { open, failed } = useFileOpening(props);
  return (
    <li>
      <div>
        <Name>{file.fileName}</Name>
        <About>{`${FILE_LABEL[file.contentType]}, ${formatBytes(file.byteSize)}`}</About>
        {failed ? <Notice tone="warning">The file could not be opened. Try again.</Notice> : null}
      </div>
      <Button
        variant="tertiary"
        startIcon={isPdf ? undefined : <DownloadIcon />}
        onClick={() => void open()}
      >
        {isPdf ? 'Open' : 'Download'}
        <VisuallyHidden>{` ${file.fileName}${isPdf ? ' (opens in a new tab)' : ''}`}</VisuallyHidden>
      </Button>
    </li>
  );
}

interface FolderProps {
  live: LivePlayable;
  files: readonly LessonFile[];
  /** Opens the lesson again, which brings the files it has now. */
  renew: () => void;
}

/** A lesson with several files. Opening it was all there is to do, except for who began before. */
export function FolderPlayer({ live, files, renew }: FolderProps): JSX.Element {
  return (
    <Stage>
      <Files aria-label="Files">
        {files.map((file) => (
          <FileRow key={file.fileId} live={live} file={file} renew={renew} />
        ))}
      </Files>
      {live.course.state === 'in_progress' ? (
        <Under>
          <Actions>
            <FileFinish live={live} />
          </Actions>
        </Under>
      ) : null}
    </Stage>
  );
}
