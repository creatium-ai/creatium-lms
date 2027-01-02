'use client';

import type { LaunchResponse } from '@open-lms/contracts';
import { Button, DownloadIcon, formatBytes, Notice } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { FILE_LABEL } from '../../_api/lesson-file';
import { VisuallyHidden } from '../../admin/_ui/parts';
import { fileAddress } from '../_client/lesson-file';
import { Stage } from '../_practice/Practice.styles';
import { Actions, Lines, Panel } from './CourseView.styles';
import { useNextFocus } from './EmbedPlayer';
import { EmbedFrame, Row } from './EmbedPlayer.styles';
import { FileFinish } from './FileFinish';
import { FolderPlayer } from './FolderPlayer';
import { LessonMark } from './LessonMark';
import { Under } from './look';
import { NotOpen } from './NotOpen';
import type { PlayerProps } from './players';
import { showsPdf } from './shows-pdf';
import { useArrival } from './use-arrival';
import { PDF, useFileOpening, type OpenedFile } from './use-file-opening';
import { useFileThere } from './use-file-there';
import { NewTabLink } from './Video.styles';

/** Asks the viewer to leave out its list of pages: it takes half the width of a lesson. */
const NO_LIST = '#navpanes=0';

const filesOf = ({ content }: LaunchResponse) => (content.kind === 'file' ? content : undefined);

/** A PDF in the browser's own viewer, once it is known to come: a frame would show a refusal as it is. */
function Framed({ live, file, renew }: OpenedFile): JSX.Element {
  const { there, look } = useFileThere({ file, at: live.at, renew });
  const next = useNextFocus(live.course.state === 'in_progress');
  if (there !== 'there') {
    return <NotOpen what="file" failed={there === 'failed'} again={renew} />;
  }
  const address = fileAddress(live.at, file.fileId);
  return (
    <Stage>
      {/* No `sandbox`: with one, no browser starts its viewer. The file has a policy of its own. */}
      <EmbedFrame src={address + NO_LIST} title={file.fileName} />
      <Under>
        <Row>
          <FileFinish live={live} />
          <NewTabLink
            ref={next}
            href={address}
            target="_blank"
            rel="noopener noreferrer"
            onClick={look}
          >
            Open in a new tab
          </NewTabLink>
        </Row>
      </Under>
    </Stage>
  );
}

/** A file that opens outside the page: what it is, and the way to it. */
function Outside({ live, file, renew }: OpenedFile): JSX.Element {
  const isPdf = file.contentType === PDF;
  const { open, failed, wasOpened } = useFileOpening({ live, file, renew });
  const canFinish = live.course.state === 'in_progress';
  const next = useNextFocus<HTMLButtonElement>(canFinish);
  const isNext = wasOpened && canFinish;
  return (
    <Panel>
      <LessonMark course={live.course} />
      <Lines>
        <p>{file.fileName}</p>
        <p>{`${FILE_LABEL[file.contentType]}, ${formatBytes(file.byteSize)}`}</p>
      </Lines>
      <Actions>
        <Button
          ref={next}
          size="lg"
          variant={isNext ? 'secondary' : 'primary'}
          startIcon={isPdf ? undefined : <DownloadIcon />}
          onClick={() => void open()}
        >
          {isPdf ? 'Open' : 'Download'}
          {isPdf ? <VisuallyHidden> (opens in a new tab)</VisuallyHidden> : null}
        </Button>
        {failed ? <Notice tone="warning">The file could not be opened. Try again.</Notice> : null}
        <Under>
          <FileFinish live={live} quiet={!isNext} />
        </Under>
      </Actions>
    </Panel>
  );
}

/**
 * A lesson that is a PDF, a Word file or slides. It is done when the learner says so, and with
 * several files as soon as it is opened.
 */
export function FilePlayer({ live }: PlayerProps): JSX.Element {
  const { opened, failed, again } = useArrival(live, filesOf);
  if (opened === null || failed) {
    return <NotOpen what="file" failed={failed} again={again} />;
  }
  const { file, more = [] } = opened;
  if (more.length > 0) {
    return <FolderPlayer live={live} files={[file, ...more]} renew={again} />;
  }
  const Opened = file.contentType === PDF && showsPdf() ? Framed : Outside;
  return <Opened live={live} file={file} renew={again} />;
}
