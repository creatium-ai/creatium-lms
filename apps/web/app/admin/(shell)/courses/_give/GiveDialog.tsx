'use client';

import { Button, Checkbox, Dialog, Notice } from '@open-lms/maker-ui';
import { useEffect, useRef, type JSX } from 'react';
import { SendingActions, SendingBody, served } from '../../people/_choose/BulkDialog';
import * as S from '../_enrol/styles';
import { ChooseCourses } from './ChooseCourses';
import {
  alreadyText,
  countsText,
  GIVE_COPY as C,
  giveTitle,
  moveText,
  previewLines,
  savedText,
  sizeText,
} from './copy';
import { Problem } from './Problem';
import { useGive, type Give } from './useGive';
import { useRounds, type Rounds } from './useRounds';

export interface GiveDialogProps {
  /** Who gets them, by id, with their names. */
  people: ReadonlyMap<string, string>;
  /** Said above the courses, where it is not plain from the page. */
  note?: string;
  /** `saved`: the choice of people has served. */
  onClose: (saved: boolean) => void;
}

interface StepProps {
  give: Give;
  rounds: Rounds;
  people: GiveDialogProps['people'];
}

/** What is new on screen, read out from its first line. */
function Told({ first, lines }: { first: string[]; lines: string[] }): JSX.Element {
  const top = useRef<HTMLDivElement>(null);
  const said = first.join(' ');
  useEffect(() => top.current?.focus(), [said]);
  return (
    <S.Stack>
      <S.Told ref={top} tabIndex={-1}>
        {first.map((line) => (
          <S.Summary key={line}>{line}</S.Summary>
        ))}
      </S.Told>
      {lines.map((line) => (
        <S.Text key={line}>{line}</S.Text>
      ))}
    </S.Stack>
  );
}

/** What saving does, and the one question there can be before it. */
function Preview({ give, people }: Pick<StepProps, 'give' | 'people'>): JSX.Element | null {
  const { step, courses, moves, setMoves, busy, stale } = give;
  if (step.kind !== 'preview') {
    return null;
  }
  const { counts, dueAt } = step;
  const names = new Map([...courses].map(([id, { title }]) => [id, title]));
  return (
    <>
      <Told
        first={[sizeText(counts), countsText(counts)]}
        lines={previewLines({ counts, people, courses: names, dueAt, moves })}
      />
      {dueAt === null || counts.haveIt.length === 0 ? null : (
        <Checkbox
          label={moveText(counts.haveIt.length)}
          checked={moves}
          disabled={busy || stale}
          onChange={setMoves}
        />
      )}
    </>
  );
}

function Body({ give, people, rounds }: StepProps): JSX.Element {
  const { step } = give;
  if (rounds.sending.step.kind !== 'choosing') {
    const { sending, words, place } = rounds;
    return <SendingBody {...{ sending, words, place }} chosen={people} running={C.running} />;
  }
  if (step.kind === 'choose') {
    return <ChooseCourses {...give} who={people.size} />;
  }
  if (step.kind === 'saved') {
    const { given, existing } = step.saved;
    const already = alreadyText(existing);
    return <Told first={[savedText(given)]} lines={already === null ? [] : [already]} />;
  }
  return <Preview give={give} people={people} />;
}

type ActionsProps = Omit<StepProps, 'people'> & Pick<GiveDialogProps, 'onClose'>;

/** Counted, and now to be saved. */
function SaveActions({ give, rounds }: Omit<ActionsProps, 'onClose'>): JSX.Element {
  const { step, busy, stale } = give;
  const canSave = rounds.isNeeded
    ? rounds.hasAny
    : step.kind === 'preview' && step.counts.seen !== undefined;
  const save = rounds.isNeeded ? rounds.start : give.save;
  return (
    <>
      <Button variant="secondary" disabled={busy} onClick={give.back}>
        {C.back}
      </Button>
      {stale || canSave ? (
        <Button loading={busy} onClick={stale ? give.count : save}>
          {stale ? C.again : C.give}
        </Button>
      ) : null}
    </>
  );
}

function Actions({ give, rounds, onClose }: ActionsProps): JSX.Element {
  const { step, busy, courses } = give;
  const { sending, start } = rounds;
  if (sending.step.kind !== 'choosing') {
    return <SendingActions {...{ sending, onClose }} ready send={C.give} onSend={start} />;
  }
  if (step.kind === 'saved') {
    return <Button onClick={() => onClose(true)}>{C.done}</Button>;
  }
  if (step.kind === 'preview') {
    return <SaveActions give={give} rounds={rounds} />;
  }
  return (
    <>
      <Button variant="secondary" disabled={busy} onClick={() => onClose(false)}>
        {C.cancel}
      </Button>
      <Button loading={busy} disabled={courses.size === 0} onClick={give.count}>
        {C.count}
      </Button>
    </>
  );
}

function Giving({ people, note, onClose }: GiveDialogProps): JSX.Element {
  const give = useGive(people);
  const rounds = useRounds(people, give);
  const { step, says } = give;
  return (
    <Dialog
      open
      size="form"
      title={giveTitle(people.size)}
      description={step.kind === 'choose' ? note : undefined}
      busy={give.busy || rounds.sending.step.kind === 'running'}
      onClose={() => onClose(step.kind === 'saved' || served(rounds.sending))}
      actions={<Actions give={give} rounds={rounds} onClose={onClose} />}
    >
      <S.Stack>
        {says === null ? null : (
          <Notice tone={says.tone} role={says.tone === 'warning' ? 'alert' : 'status'}>
            {says.text}
          </Notice>
        )}
        <Body give={give} rounds={rounds} people={people} />
      </S.Stack>
    </Dialog>
  );
}

/**
 * Courses for several people: choose, see what it comes to, then save. Several courses are saved
 * all or not at all. One course can also go to more people, and move the date of who has it.
 */
export function GiveDialog(props: GiveDialogProps): JSX.Element {
  const { people, onClose } = props;
  if (people.size === 0) {
    return <Problem title={C.give} text={C.nobody} onClose={() => onClose(false)} />;
  }
  return <Giving {...props} />;
}
