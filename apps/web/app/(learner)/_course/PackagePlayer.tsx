'use client';

import { Button, Notice, PlayIcon } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { Lines } from './CourseView.styles';
import { Focused } from './Focused';
import { LessonMark } from './LessonMark';
import { useLessonFrame, useLessonParts } from './look';
import { MAYBE_LOST } from './midway';
import {
  CONTINUE_HERE,
  COVER_NOTE,
  DONE_BY_TOOL,
  DONE_ON_OPEN,
  HOW_IT_COUNTS,
  LAUNCH_PROBLEM,
  opensAddon,
  START_LABEL,
  type CoverNote,
} from './package-copy';
import { PackageCover } from './PackageCover';
import { PackageStage } from './PackageStage';
import { PackageWindow } from './PackageWindow';
import type { PlayerProps } from './players';
import { ProgressBar } from './ProgressBar';
import { shareOf, type LivePlayable, type Playable } from './use-course';
import { usePackage, type PackageCourse } from './use-package';
import { CoverBox, Stage } from './Video.styles';
import { useWords } from './words';

/** The content the learner was in has gone: the note takes its place and its focus. */
function CoverNoteText({ note, unsaved }: { note: CoverNote; unsaved: boolean }): JSX.Element {
  const say = useWords();
  const { tone, text } = COVER_NOTE[note];
  const lost = say(MAYBE_LOST);
  // One note says it already.
  const adds = unsaved && note !== 'refused' && lost !== '';
  return (
    <Focused>
      <Notice tone={adds ? 'warning' : tone}>{adds ? `${say(text)} ${lost}` : say(text)}</Notice>
    </Focused>
  );
}

interface CoverProps {
  live: LivePlayable;
  play: PackageCourse;
  begin: () => void;
}

interface CoverHere {
  live: LivePlayable;
  play: PackageCourse;
  begin: () => void;
  inPage: boolean;
}

function countsBy({ kind, completion }: Playable['course']): string {
  if (kind === 'lti') {
    return DONE_BY_TOOL;
  }
  return completion?.rule === 'on_open' ? DONE_ON_OPEN : HOW_IT_COUNTS;
}

/** What says how it counts, until it is done. */
function Counts({ course }: { course: Playable }): JSX.Element | null {
  const say = useWords();
  const { addon } = course.course;
  return course.state === 'completed' ? null : (
    <Lines>
      {addon ? <p>{opensAddon(addon)}</p> : null}
      <p>{say(countsBy(course.course))}</p>
    </Lines>
  );
}

function PlainCover({ live, label, play, begin }: CoverProps & { label: string }): JSX.Element {
  const { course, picture } = live;
  const { Picture, poster } = useLessonParts();
  return (
    <CoverBox className={poster}>
      {Picture ? (
        <Picture picture={picture} title={course.course.title} />
      ) : (
        <LessonMark course={course} />
      )}
      <Button size="lg" startIcon={<PlayIcon />} loading={play.state.starting} onClick={begin}>
        {label}
      </Button>
      <Counts course={course} />
      {course.attempt === null ? null : <ProgressBar value={shareOf(course)} target={null} />}
    </CoverBox>
  );
}

function Cover({ live, play, begin, inPage }: CoverHere): JSX.Element {
  const say = useWords();
  const { course } = live;
  const { note, unsaved, problem, starting } = play.state;
  const label = note === 'elsewhere' ? CONTINUE_HERE : say(START_LABEL[course.state]);
  // A theme that shows lessons in a frame of its own has no pictures.
  const hasPicture = useLessonFrame() === null && inPage;
  return (
    <Stage>
      {note === null ? null : <CoverNoteText note={note} unsaved={unsaved} />}
      {hasPicture ? (
        <>
          <PackageCover live={live} label={label} starting={starting} onPlay={begin} />
          <Counts course={course} />
        </>
      ) : (
        <PlainCover live={live} label={label} play={play} begin={begin} />
      )}
      <div role="status">
        {problem === null ? null : <Notice tone="warning">{say(LAUNCH_PROBLEM[problem])}</Notice>}
      </div>
    </Stage>
  );
}

interface PackagePlayerProps extends PlayerProps {
  /** Among the words of a page: it shows its course's picture there. */
  inPage?: boolean;
  onBegin?: () => void;
  canBegin?: boolean;
}

/** A SCORM, cmi5 or outside tool course: a cover until the learner starts it, then its content. */
export function PackagePlayer({
  live,
  onBegin,
  canBegin = true,
  inPage = false,
}: PackagePlayerProps): JSX.Element | null {
  const play = usePackage(live);
  const { opening, run } = play.state;
  if (opening === null) {
    if (!canBegin) {
      return null;
    }
    const begin = () => {
      onBegin?.();
      play.begin();
    };
    return <Cover live={live} play={play} begin={begin} inPage={inPage} />;
  }
  const Open = opening.ownWindow ? PackageWindow : PackageStage;
  return <Open key={run} opening={opening} course={play} live={live} />;
}
