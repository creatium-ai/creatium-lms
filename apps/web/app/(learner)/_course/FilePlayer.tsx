'use client';

import type { LaunchResponse, LessonFile } from '@open-lms/contracts';
import { Button, DownloadIcon, formatBytes, Notice } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import { FILE_LABEL } from '../../_api/lesson-file';
import { VisuallyHidden } from '../../admin/_ui/parts';
import { fileAddress, type FileThere } from '../_client/lesson-file';
import { Stage } from '../_practice/Practice.styles';
import { Actions, Lines, Panel } from './CourseView.styles';
import { useNextFocus } from './EmbedPlayer';
import { EmbedFrame, Row } from './EmbedPlayer.styles';
import { LessonMark } from './LessonMark';
import { useFinish } from './LinkPlayer';
import { Under } from './look';
import { NotOpen } from './NotOpen';
import type { PlayerProps } from './players';
import { showsPdf } from './shows-pdf';
import { useArrival } from './use-arrival';
import type { LivePlayable } from './use-course';
import { useFileThere, useLook } from './use-file-there';
import { NewTabLink } from './Video.styles';

const PDF = 'application/pdf';
/** Asks the viewer to leave out its list of pages: it takes half the width of a lesson. */
const NO_LIST = '#navpanes=0';

const fileOf = ({ content }: LaunchResponse): LessonFile | undefined =>
  content.kind === 'file' ? content.file : undefined;

/** The browser saves it, and stays on this page also when the file does not come. */
function download(address: string): void {
  const link = document.createElement('a');
  link.href = address;
  link.download = '';
  link.click();
}

interface FinishProps {
  live: LivePlayable;
  /** Something else is to be done first. */
  quiet?: boolean;
}

function Finish({ live, quiet = false }: FinishProps): JSX.Element {
  const finish = useFinish(live);
  return (
    <>
      {live.course.state === 'in_progress' ? (
        <Button
          size="lg"
          variant={quiet ? 'secondary' : 'primary'}
          loading={finish.status === 'pending'}
          onClick={finish.run}
        >
          I have finished
        </Button>
      ) : null}
      {finish.status === 'failed' ? (
        <Notice tone="warning">That did not save. Try again.</Notice>
      ) : null}
    </>
  );
}

interface OpenedProps {
  live: LivePlayable;
  file: LessonFile;
  /** Opens the lesson again. */
  renew: () => void;
}

/** A PDF in the browser's own viewer, once it is known to come: a frame would show a refusal as it is. */
function Framed({ live, file, renew }: OpenedProps): JSX.Element {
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
          <Finish live={live} />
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

/** Opens a PDF in a tab, or saves another file, unless the lesson has a new one by now. */
function useOpening({ live, file, renew }: OpenedProps, isPdf: boolean) {
  const look = useLook({ file, at: live.at, renew });
  const [there, setThere] = useState<FileThere | null>(null);
  const open = async () => {
    if (isPdf) {
      // At once: a browser stops a tab that opens some time after the press.
      window.open(fileAddress(live.at, file.fileId), '_blank', 'noopener');
    }
    const found = await look();
    setThere(found);
    if (found === 'there' && !isPdf) {
      download(fileAddress(live.at, file.fileId, true));
    }
  };
  return { open, failed: there === 'failed', wasOpened: there === 'there' };
}

/** A file that opens outside the page: what it is, and the way to it. */
function Outside({ live, file, renew }: OpenedProps): JSX.Element {
  const isPdf = file.contentType === PDF;
  const { open, failed, wasOpened } = useOpening({ live, file, renew }, isPdf);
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
          <Finish live={live} quiet={!isNext} />
        </Under>
      </Actions>
    </Panel>
  );
}

/** A lesson that is a PDF, a Word file or slides. It is done when the learner says so. */
export function FilePlayer({ live }: PlayerProps): JSX.Element {
  const { opened: file, failed, again } = useArrival(live, fileOf);
  if (file === null || failed) {
    return <NotOpen what="file" failed={failed} again={again} />;
  }
  const Opened = file.contentType === PDF && showsPdf() ? Framed : Outside;
  return <Opened live={live} file={file} renew={again} />;
}
