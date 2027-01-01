'use client';

import type { LinkActivity } from '@open-lms/contracts';
import { Button, Notice, PlayIcon } from '@open-lms/maker-ui';
import { useEffect, useRef, useState, type JSX, type MouseEventHandler } from 'react';
import { Stage } from '../_practice/Practice.styles';
import { FRAME_LIMITS, FRAME_NEEDS, FRAME_PLAYS } from '../../_ui/frame-policy';
import { Actions, Lines, Panel } from './CourseView.styles';
import { EmbedFrame, Row } from './EmbedPlayer.styles';
import { frameAddress, tabAddress } from '../../_ui/embed-address';
import { LessonMark } from './LessonMark';
import { LinkPlayer, useFinish } from './LinkPlayer';
import { Under } from './look';
import type { PlayerProps } from './players';
import type { LivePlayable, Playable } from './use-course';
import { useEmbed, type Embed, type OpenedEmbed } from './use-embed';
import { NewTabLink } from './Video.styles';

const START: Readonly<Record<LinkActivity | 'page', string>> = {
  video: 'Start the video',
  assessment: 'Start the assessment',
  roleplay: 'Start the roleplay',
  coach: 'Start coaching',
  simulation: 'Start the simulation',
  page: 'Open the page',
};

function startLabel({ state, course }: Playable): string {
  if (state === 'not_started') {
    return START[course.activity ?? 'page'];
  }
  return state === 'in_progress' ? 'Continue' : 'Open again';
}

const RULE_LINE: Readonly<Record<string, string>> = {
  on_open: 'It counts as completed once you open it.',
  on_confirm: 'When you are done, choose I have finished.',
};

const ruleLine = ({ state, course }: Playable): string | undefined =>
  state === 'completed' ? undefined : RULE_LINE[course.completion?.rule ?? ''];

interface CoverProps {
  course: Playable;
  status: Embed['status'];
  onStart: MouseEventHandler<HTMLButtonElement>;
}

function Cover({ course, status, onStart }: CoverProps): JSX.Element {
  const line = ruleLine(course);
  return (
    <Panel>
      <LessonMark course={course} />
      <Actions>
        <Button
          size="lg"
          startIcon={<PlayIcon />}
          loading={status === 'starting'}
          onClick={onStart}
        >
          {startLabel(course)}
        </Button>
      </Actions>
      {line ? (
        <Lines>
          <p>{line}</p>
        </Lines>
      ) : null}
      {status === 'failed' ? <Notice tone="warning">It could not start. Try again.</Notice> : null}
    </Panel>
  );
}

/** The pressed button goes away with the answer. What is left beside it takes the focus it had. */
export function useNextFocus<Next extends HTMLElement = HTMLAnchorElement>(canFinish: boolean) {
  const next = useRef<Next>(null);
  const could = useRef(canFinish);
  useEffect(() => {
    if (could.current && !canFinish && document.activeElement === document.body) {
      next.current?.focus();
    }
    could.current = canFinish;
  }, [canFinish]);
  return next;
}

interface UnderFrameProps {
  live: LivePlayable;
  url: string;
  /** With no frame above, the link is what took the place of the pressed button. */
  focusLink: boolean;
}

/** Replace the vanished start button only if the learner hasn't moved on while waiting. */
function focusAfterStart(target: HTMLElement | null) {
  if (document.activeElement === document.body) {
    target?.focus();
  }
}

function UnderFrame({ live, url, focusLink }: UnderFrameProps): JSX.Element {
  const finish = useFinish(live);
  const { state, course } = live.course;
  const canFinish = course.completion?.rule === 'on_confirm' && state === 'in_progress';
  const next = useNextFocus(canFinish);
  useEffect(() => {
    if (focusLink) {
      focusAfterStart(next.current);
    }
  }, [focusLink, next]);
  return (
    <Under>
      <Row>
        {canFinish ? (
          <Button size="lg" loading={finish.status === 'pending'} onClick={finish.run}>
            I have finished
          </Button>
        ) : null}
        {/* For a site that refuses to be framed: nothing tells this page that one did. */}
        <span>
          {!focusLink && 'Nothing showing? '}
          <NewTabLink ref={next} href={tabAddress(url)} target="_blank" rel="noopener noreferrer">
            Open it in a new tab.
          </NewTabLink>
        </span>
      </Row>
      {finish.status === 'failed' ? (
        <Notice tone="warning">That did not save. Try again.</Notice>
      ) : null}
    </Under>
  );
}

function EmbedStage({ live, opened }: { live: LivePlayable; opened: OpenedEmbed }): JSX.Element {
  const frame = useRef<HTMLIFrameElement>(null);
  const { title, activity } = live.course.course;
  useEffect(() => focusAfterStart(frame.current), []);
  return (
    <Stage>
      {opened.framed ? (
        <EmbedFrame
          ref={frame}
          src={frameAddress(opened.url)}
          title={title}
          data-wide={activity === 'video' ? '' : undefined}
          allow={opened.mayRecord ? FRAME_NEEDS : FRAME_PLAYS}
          sandbox={FRAME_LIMITS}
          referrerPolicy="origin"
          allowFullScreen
        />
      ) : (
        <Notice tone="info">This cannot be shown here.</Notice>
      )}
      <UnderFrame live={live} url={opened.url} focusLink={!opened.framed} />
    </Stage>
  );
}

/** A lesson on another site that plays inside this page: a cover until the learner starts it. */
export function EmbedPlayer(props: PlayerProps): JSX.Element {
  const { live } = props;
  const embed = useEmbed(live);
  const [focusOpen, setFocusOpen] = useState(false);
  const { opened } = embed;
  if (embed.status === 'ours') {
    return <LinkPlayer {...props} focusOpen={focusOpen} />;
  }
  return opened === null ? (
    <Cover
      course={live.course}
      status={embed.status}
      onStart={(event) => {
        setFocusOpen(event.currentTarget === document.activeElement);
        void embed.begin();
      }}
    />
  ) : (
    <EmbedStage key={opened.launchId} live={live} opened={opened} />
  );
}
