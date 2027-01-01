'use client';

import type { LaunchResponse } from '@open-lms/contracts';
import { Button, Notice } from '@open-lms/maker-ui';
import type { JSX, ReactNode } from 'react';
import { Book } from './Book';
import { pageLms } from '../../_lms/page-lms';
import { forLms } from '../../_lms/page-param';
import { PageBody, type PageBodyProps } from '../../_page/PageBody';
import { useCalls } from './calls';
import { useFinish } from './LinkPlayer';
import { Under, useLessonFrame } from './look';
import { NotOpen } from './NotOpen';
import { Finish, FrameTitle, Sheet } from './PagePlayer.styles';
import type { PlayerProps } from './players';
import { useArrival } from './use-arrival';
import { Stage } from './Video.styles';

const wordsOf = ({ page }: LaunchResponse) => page;

interface WrittenProps extends Pick<PlayerProps, 'live'>, Pick<PageBodyProps, 'doc' | 'packaged'> {
  children?: ReactNode;
  /** The reader of a branching page came to an ending. */
  onEnd?: () => void;
}

/** The words of a lesson on their sheet. */
export function Written({ live, doc, packaged, children, onEnd }: WrittenProps): JSX.Element {
  const { pictureAddress } = useCalls();
  const isFramed = useLessonFrame() !== null;
  // A picture sends no header of ours, so its address names the LMS.
  const pictureAt = (id: string): string => forLms(pictureAddress(live.at, id), pageLms());
  return (
    <>
      <Sheet data-framed={isFramed || undefined}>
        {/* The frame says it to a screen reader already. */}
        {isFramed ? <FrameTitle aria-hidden="true">{live.course.course.title}</FrameTitle> : null}
        {doc.book ? (
          <Book doc={doc} pictureAt={pictureAt} onEnd={onEnd}>
            {children}
          </Book>
        ) : (
          <PageBody doc={doc} pictureAt={pictureAt} packaged={packaged} />
        )}
      </Sheet>
      {!doc.book && children}
    </>
  );
}

/** A lesson that is read here: its words, then the way to say it was read. */
export function PagePlayer({ live }: PlayerProps): JSX.Element {
  const { opened: doc, failed, again } = useArrival(live, wordsOf);
  const finish = useFinish(live);
  if (doc === null) {
    return <NotOpen what="page" failed={failed} again={again} />;
  }
  const isOpen = live.course.state === 'in_progress';
  return (
    <Stage>
      <Written live={live} doc={doc} onEnd={isOpen ? finish.run : undefined}>
        {isOpen ? (
          <Under>
            <Finish>
              <Button size="lg" loading={finish.status === 'pending'} onClick={finish.run}>
                I have finished
              </Button>
            </Finish>
          </Under>
        ) : null}
      </Written>
      {finish.status === 'failed' ? (
        <Notice tone="warning">That did not save. Try again.</Notice>
      ) : null}
    </Stage>
  );
}
