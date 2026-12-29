'use client';

import { Button, Notice, Spinner } from '@open-lms/maker-ui';
import { Book } from './Book';
import type { JSX, ReactNode } from 'react';
import { pageLms } from '../../_lms/page-lms';
import { forLms } from '../../_lms/page-param';
import { PageBody, type PageBodyProps } from '../../_page/PageBody';
import { useCalls } from './calls';
import { Actions, Panel } from './CourseView.styles';
import { useFinish } from './LinkPlayer';
import { Under, useLessonFrame } from './look';
import { Finish, FrameTitle, Sheet } from './PagePlayer.styles';
import type { PlayerProps } from './players';
import { usePage } from './use-page';
import { Stage } from './Video.styles';

const FINISHED = 'I have finished';

export function NotOpen({ failed, again }: { failed: boolean; again: () => void }): JSX.Element {
  return (
    <Panel>
      {failed ? (
        <>
          <Notice tone="warning">The page could not be opened.</Notice>
          <Actions>
            <Button onClick={again}>Try again</Button>
          </Actions>
        </>
      ) : (
        <Spinner label="Opening the page" />
      )}
    </Panel>
  );
}

interface WrittenProps extends Pick<PlayerProps, 'live'>, Pick<PageBodyProps, 'doc' | 'packaged'> {
  children?: ReactNode;
}

/** The words of a lesson on their sheet. */
export function Written({ live, doc, packaged, children }: WrittenProps): JSX.Element {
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
          <Book doc={doc} pictureAt={pictureAt}>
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
  const { doc, failed, again } = usePage(live);
  const finish = useFinish(live);
  if (doc === null) {
    return <NotOpen failed={failed} again={again} />;
  }
  return (
    <Stage>
      <Written live={live} doc={doc}>
        {live.course.state === 'in_progress' ? (
          <Under>
            <Finish>
              <Button size="lg" loading={finish.status === 'pending'} onClick={finish.run}>
                {FINISHED}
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
