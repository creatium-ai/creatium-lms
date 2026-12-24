'use client';

import { Button, Notice, Spinner } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { PageBody } from '../../_page/PageBody';
import { Actions, Panel } from './CourseView.styles';
import { useFinish } from './LinkPlayer';
import { Finish, Sheet } from './PagePlayer.styles';
import type { PlayerProps } from './players';
import { usePage } from './use-page';
import { Stage } from './Video.styles';

const FINISHED = 'I have finished';

/** A lesson that is read here: its words, then the way to say it was read. */
export function PagePlayer({ live }: PlayerProps): JSX.Element {
  const { doc, failed, again } = usePage(live);
  const finish = useFinish(live);
  if (doc === null) {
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
  const pictureAt = (id: string): string => `/learner-api/me/courses/${live.at}/pictures/${id}`;
  return (
    <Stage>
      <Sheet>
        <PageBody doc={doc} pictureAt={pictureAt} />
      </Sheet>
      {live.course.state === 'in_progress' ? (
        <Finish>
          <Button size="lg" loading={finish.status === 'pending'} onClick={finish.run}>
            {FINISHED}
          </Button>
        </Finish>
      ) : null}
      {finish.status === 'failed' ? (
        <Notice tone="warning">That did not save. Try again.</Notice>
      ) : null}
    </Stage>
  );
}
