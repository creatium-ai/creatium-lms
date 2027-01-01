'use client';

import type { PollContent } from '@open-lms/contracts';
import { Button, Checkbox, Notice, RadioGroup } from '@open-lms/maker-ui';
import type { FormEvent, JSX } from 'react';
import { Focused } from '../_course/Focused';
import { useLessonFrame } from '../_course/look';
import { NotOpen } from '../_course/NotOpen';
import { FrameTitle } from '../_course/PagePlayer.styles';
import type { PlayerProps } from '../_course/players';
import { Stage } from '../_course/Video.styles';
import { POLL_COPY as C, TROUBLE, whoSees } from './copy';
import { PollThanks } from './PollThanks';
import * as S from './styles';
import { usePoll, type Poll } from './use-poll';

interface FieldsProps {
  content: PollContent;
  poll: Poll;
}

function Several({ content, poll }: FieldsProps): JSX.Element {
  const { picked, pick, busy } = poll;
  return (
    <S.Several>
      <legend>{content.question}</legend>
      <p>{C.several}</p>
      {content.options.map(({ id, text }) => (
        <Checkbox
          key={id}
          label={text}
          checked={picked.includes(id)}
          disabled={busy}
          onChange={(on) => pick(on ? [...picked, id] : picked.filter((one) => one !== id))}
        />
      ))}
    </S.Several>
  );
}

const One = ({ content, poll }: FieldsProps): JSX.Element => (
  <RadioGroup
    label={<S.Asked>{content.question}</S.Asked>}
    options={content.options.map(({ id, text }) => ({ value: id, label: text }))}
    value={poll.picked[0] ?? ''}
    disabled={poll.busy}
    onChange={(id) => poll.pick([id])}
  />
);

/** The question, and before the button who will know what was picked. */
function Form({ content, poll }: FieldsProps): JSX.Element {
  const { busy, trouble, isChanging, turn } = poll;
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    void poll.send();
  };
  return (
    <S.Form noValidate onSubmit={onSubmit}>
      {content.many ? <Several {...{ content, poll }} /> : <One {...{ content, poll }} />}
      <S.Quiet>{whoSees(content.withNames)}</S.Quiet>
      {trouble === null ? null : (
        <Notice tone="warning" role="alert">
          {TROUBLE[trouble]}
        </Notice>
      )}
      <S.Buttons>
        <Button type="submit" size="lg" loading={busy}>
          {C.send}
        </Button>
        {isChanging ? (
          <Button size="lg" variant="secondary" disabled={busy} onClick={() => turn(false)}>
            {C.keep}
          </Button>
        ) : null}
      </S.Buttons>
    </S.Form>
  );
}

/** A lesson that asks one question. Sending an answer finishes it. */
export function PollPlayer({ live }: PlayerProps): JSX.Element {
  const poll = usePoll(live);
  const isFramed = useLessonFrame() !== null;
  const { content, mine, isChanging, failed, again } = poll;
  if (content === null || mine === null) {
    return <NotOpen what="poll" failed={failed} again={again} />;
  }
  const isAnswered = mine.optionIds.length > 0 && !isChanging;
  return (
    <Stage>
      <S.Card data-framed={isFramed || undefined}>
        {/* The frame says it to a screen reader already. */}
        {isFramed ? <FrameTitle aria-hidden="true">{live.course.course.title}</FrameTitle> : null}
        {isAnswered ? (
          <Focused>
            <PollThanks content={content} mine={mine} onChange={() => poll.turn(true)} />
          </Focused>
        ) : (
          <Form content={content} poll={poll} />
        )}
      </S.Card>
    </Stage>
  );
}
