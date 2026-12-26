'use client';

import type { LaunchResponse, LessonFile } from '@open-lms/contracts';
import { Button, DownloadIcon, formatBytes, Notice } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import { FILE_LABEL } from '../../_api/lesson-file';
import { pageLms } from '../../_lms/page-lms';
import { forLms } from '../../_lms/page-param';
import { VisuallyHidden } from '../../admin/_ui/parts';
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
import { NewTabLink } from './Video.styles';

const PDF = 'application/pdf';
/** Asks the viewer to leave out its list of pages: it takes half the width of a lesson. */
const NO_LIST = '#navpanes=0';

const fileOf = ({ content }: LaunchResponse): LessonFile | undefined =>
  content.kind === 'file' ? content.file : undefined;

/** A frame, a link and a download send no header of ours, so their address names the LMS. */
const addressOf = ({ at }: LivePlayable, query = ''): string =>
  forLms(`/learner-api/me/courses/${at}/file${query}`, pageLms());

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

/** A PDF in the browser's own viewer. */
function Framed({ live, file }: { live: LivePlayable; file: LessonFile }): JSX.Element {
  const next = useNextFocus(live.course.state === 'in_progress');
  const address = addressOf(live);
  return (
    <Stage>
      {/* No `sandbox`: with one, no browser starts its viewer. The file has a policy of its own. */}
      <EmbedFrame src={address + NO_LIST} title={file.fileName} />
      <Under>
        <Row>
          <Finish live={live} />
          <NewTabLink ref={next} href={address} target="_blank" rel="noopener noreferrer">
            Open in a new tab
          </NewTabLink>
        </Row>
      </Under>
    </Stage>
  );
}

/** A file that opens outside the page: what it is, and the way to it. */
function Outside({ live, file }: { live: LivePlayable; file: LessonFile }): JSX.Element {
  const [wasOpened, setOpened] = useState(false);
  const isPdf = file.contentType === PDF;
  const open = () => {
    setOpened(true);
    if (isPdf) {
      window.open(addressOf(live), '_blank', 'noopener');
    } else {
      download(addressOf(live, '?download=true'));
    }
  };
  const isNext = wasOpened && live.course.state === 'in_progress';
  return (
    <Panel>
      <LessonMark course={live.course} />
      <Lines>
        <p>{file.fileName}</p>
        <p>{`${FILE_LABEL[file.contentType]}, ${formatBytes(file.byteSize)}`}</p>
      </Lines>
      <Actions>
        <Button
          size="lg"
          variant={isNext ? 'secondary' : 'primary'}
          startIcon={isPdf ? undefined : <DownloadIcon />}
          onClick={open}
        >
          {isPdf ? 'Open' : 'Download'}
          {isPdf ? <VisuallyHidden> (opens in a new tab)</VisuallyHidden> : null}
        </Button>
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
  if (file === null) {
    return <NotOpen what="file" failed={failed} again={again} />;
  }
  return file.contentType === PDF && showsPdf() ? (
    <Framed live={live} file={file} />
  ) : (
    <Outside live={live} file={file} />
  );
}
