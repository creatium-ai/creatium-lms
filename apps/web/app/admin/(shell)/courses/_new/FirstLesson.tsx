'use client';

import { Button } from '@open-lms/maker-ui';
import { useId, type JSX, type RefObject } from 'react';
import plans from '../_cover/photos/two-people-plans.webp';
import sunset from '../_cover/photos/desk-sunset.webp';
import type { LinkValues } from '../_form/link-shown';
import * as S from './first-styles';
import { FIRST_COPY as C } from './new-copy';

type Kind = LinkValues['activity'];

interface Choice {
  kind: Kind;
  title: string;
  about: string;
  picture: string;
}

const CHOICES: readonly Choice[] = [
  { kind: 'video', ...C.video, picture: '/assets/site/img/gaze.webp' },
  { kind: 'coach', ...C.coach, picture: '/assets/site/img/terrace.webp' },
  { kind: 'roleplay', ...C.roleplay, picture: plans.src },
  { kind: 'page', ...C.page, picture: sunset.src },
];

/** What is asked while nothing is in the course. */
export const FirstHead = ({ at }: { at: RefObject<HTMLHeadingElement | null> }): JSX.Element => (
  <S.Head>
    <S.Question ref={at} tabIndex={-1}>
      {C.title}
    </S.Question>
    <S.Line>{C.lead}</S.Line>
  </S.Head>
);

export interface FirstLessonProps {
  busy: boolean;
  /** Asks for a lesson: a link of that kind, or without one a pick from the library. */
  onAdd: (kind?: Kind) => void;
}

function ChoiceCard({ choice, busy, onAdd }: FirstLessonProps & { choice: Choice }): JSX.Element {
  const id = useId();
  const { kind, title, about, picture } = choice;
  return (
    <S.Choice
      type="button"
      disabled={busy}
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-about`}
      onClick={() => onAdd(kind)}
    >
      <img src={picture} alt="" />
      <b id={`${id}-title`}>{title}</b>
      <span id={`${id}-about`}>{about}</span>
    </S.Choice>
  );
}

/** What a course with nothing in it shows instead of its modules: what the first lesson can be. */
export function FirstLesson({ busy, onAdd }: FirstLessonProps): JSX.Element {
  return (
    <S.First>
      <S.Choices role="group" aria-label={C.title}>
        {CHOICES.map((choice) => (
          <ChoiceCard key={choice.kind} {...{ choice, busy, onAdd }} />
        ))}
      </S.Choices>
      <Button variant="secondary" disabled={busy} onClick={() => onAdd()}>
        {C.library}
      </Button>
    </S.First>
  );
}
