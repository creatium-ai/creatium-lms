'use client';

import { Button, Notice, PlayIcon } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { Lines } from './CourseView.styles';
import { Focused } from './Focused';
import { LessonMark } from './LessonMark';
import { MAYBE_LOST } from './midway';
import {
  CONTINUE_HERE,
  COVER_NOTE,
  DONE_BY_TOOL,
  HOW_IT_COUNTS,
  LAUNCH_PROBLEM,
  START_LABEL,
  type CoverNote,
} from './package-copy';
import { PackageStage } from './PackageStage';
import { PackageWindow } from './PackageWindow';
import type { PlayerProps } from './players';
import { ProgressBar } from './ProgressBar';
import { shareOf, type Playable } from './use-course';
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

function Cover({
  course,
  play,
  begin,
}: {
  course: Playable;
  play: PackageCourse;
  begin: () => void;
}): JSX.Element {
  const say = useWords();
  const { note, unsaved, problem, starting } = play.state;
  return (
    <Stage>
      {note === null ? null : <CoverNoteText note={note} unsaved={unsaved} />}
      <CoverBox>
        <LessonMark course={course} />
        <Button size="lg" startIcon={<PlayIcon />} loading={starting} onClick={begin}>
          {note === 'elsewhere' ? CONTINUE_HERE : say(START_LABEL[course.state])}
        </Button>
        {course.state === 'completed' ? null : (
          <Lines>
            <p>{say(course.course.kind === 'lti' ? DONE_BY_TOOL : HOW_IT_COUNTS)}</p>
          </Lines>
        )}
        {course.attempt === null ? null : <ProgressBar value={shareOf(course)} target={null} />}
      </CoverBox>
      <div role="status">
        {problem === null ? null : <Notice tone="warning">{say(LAUNCH_PROBLEM[problem])}</Notice>}
      </div>
    </Stage>
  );
}

/** A SCORM, cmi5 or outside tool course: a cover until the learner starts it, then its content. */
export function PackagePlayer({
  live,
  onBegin,
  canBegin = true,
}: PlayerProps & { onBegin?: () => void; canBegin?: boolean }): JSX.Element | null {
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
    return <Cover course={live.course} play={play} begin={begin} />;
  }
  const Open = opening.ownWindow ? PackageWindow : PackageStage;
  return <Open key={run} opening={opening} course={play} live={live} />;
}
