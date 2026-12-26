'use client';

import type { LaunchResponse } from '@open-lms/contracts';
import { Button, Notice } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { pageLms } from '../../_lms/page-lms';
import { forLms } from '../../_lms/page-param';
import { PageBody } from '../../_page/PageBody';
import { useFinish } from './LinkPlayer';
import { Under, useLessonFrame } from './look';
import { NotOpen } from './NotOpen';
import { Finish, FrameTitle, Sheet } from './PagePlayer.styles';
import type { PlayerProps } from './players';
import { useArrival } from './use-arrival';
import { Stage } from './Video.styles';

const wordsOf = ({ page }: LaunchResponse) => page;

/** A lesson that is read here: its words, then the way to say it was read. */
export function PagePlayer({ live }: PlayerProps): JSX.Element {
  const { opened: doc, failed, again } = useArrival(live, wordsOf);
  const finish = useFinish(live);
  const isFramed = useLessonFrame() !== null;
  if (doc === null) {
    return <NotOpen what="page" failed={failed} again={again} />;
  }
  // A picture sends no header of ours, so its address names the LMS.
  const pictureAt = (id: string): string =>
    forLms(`/learner-api/me/courses/${live.at}/pictures/${id}`, pageLms());
  return (
    <Stage>
      <Sheet data-framed={isFramed || undefined}>
        {/* The frame says it to a screen reader already. */}
        {isFramed ? <FrameTitle aria-hidden="true">{live.course.course.title}</FrameTitle> : null}
        <PageBody doc={doc} pictureAt={pictureAt} />
      </Sheet>
      {live.course.state === 'in_progress' ? (
        <Under>
          <Finish>
            <Button size="lg" loading={finish.status === 'pending'} onClick={finish.run}>
              I have finished
            </Button>
          </Finish>
        </Under>
      ) : null}
      {finish.status === 'failed' ? (
        <Notice tone="warning">That did not save. Try again.</Notice>
      ) : null}
    </Stage>
  );
}
