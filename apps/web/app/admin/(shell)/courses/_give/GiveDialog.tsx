'use client';

import { GIVE_COURSES_LIMITS } from '@open-lms/contracts';
import { Button, Dialog, Notice } from '@open-lms/maker-ui';
import { useEffect, useRef, type JSX } from 'react';
import * as S from '../_enrol/styles';
import { ChooseCourses } from './ChooseCourses';
import {
  alreadyText,
  countsText,
  GIVE_COPY as C,
  giveTitle,
  previewLines,
  savedText,
  sizeText,
} from './copy';
import { Problem } from './Problem';
import { useGive, type Give } from './useGive';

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

function Body({ give, people }: StepProps): JSX.Element {
  const { step, courses } = give;
  if (step.kind === 'choose') {
    return <ChooseCourses {...give} />;
  }
  if (step.kind === 'saved') {
    const { given, existing } = step.saved;
    const already = alreadyText(existing);
    return <Told first={[savedText(given)]} lines={already === null ? [] : [already]} />;
  }
  const { counts, dueAt } = step;
  return (
    <Told
      first={[sizeText(counts), countsText(counts)]}
      lines={previewLines({ counts, people, courses, dueAt })}
    />
  );
}

function Actions({ give, onClose }: { give: Give } & Pick<GiveDialogProps, 'onClose'>) {
  const { step, busy, stale, courses } = give;
  if (step.kind === 'saved') {
    return <Button onClick={() => onClose(true)}>{C.done}</Button>;
  }
  if (step.kind === 'choose') {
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
  return (
    <>
      <Button variant="secondary" disabled={busy} onClick={give.back}>
        {C.back}
      </Button>
      {stale || step.counts.seen !== undefined ? (
        <Button loading={busy} onClick={stale ? give.count : give.save}>
          {stale ? C.again : C.give}
        </Button>
      ) : null}
    </>
  );
}

function Giving({ people, note, onClose }: GiveDialogProps): JSX.Element {
  const give = useGive(people);
  const { step, says } = give;
  return (
    <Dialog
      open
      size="form"
      title={giveTitle(people.size)}
      description={step.kind === 'choose' ? note : undefined}
      busy={give.busy}
      onClose={() => onClose(step.kind === 'saved')}
      actions={<Actions give={give} onClose={onClose} />}
    >
      <S.Stack>
        {says === null ? null : (
          <Notice tone={says.tone} role={says.tone === 'warning' ? 'alert' : 'status'}>
            {says.text}
          </Notice>
        )}
        <Body give={give} people={people} />
      </S.Stack>
    </Dialog>
  );
}

/** Several courses for several people: choose, see what it comes to, then save all of it or none. */
export function GiveDialog(props: GiveDialogProps): JSX.Element {
  const { people, onClose } = props;
  if (people.size === 0 || people.size > GIVE_COURSES_LIMITS.people) {
    const text = people.size === 0 ? C.nobody : C.tooMany;
    return <Problem title={C.give} text={text} onClose={() => onClose(false)} />;
  }
  return <Giving {...props} />;
}
