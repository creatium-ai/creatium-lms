'use client';

import { Button } from '@open-lms/maker-ui';
import { useEffect, useRef, useState, type JSX, type Ref } from 'react';
import { VisuallyHidden } from '../../../_ui/parts';
import { GIVE_COPY } from '../../courses/_give/copy';
import { GiveDialog } from '../../courses/_give/GiveDialog';
import { Problem } from '../../courses/_give/Problem';
import { useEveryone } from '../../courses/_give/useEveryone';
import { AddChosenToGroup, type ChosenDialogProps } from './AddChosenToGroup';
import { countText } from './choice';
import { CHOOSE_COPY as C } from './copy';
import type { From } from '../../courses/_give/everyone';
import * as S from './styles';
import type { Choice } from './useChoice';

type Open = 'give' | 'group' | null;

interface BarProps {
  choice: Choice;
  count: string;
  onOpen: (open: Open) => void;
  onClear: () => void;
  /** Null while the page shows everyone there is. */
  onAll: (() => void) | null;
  finding: boolean;
  height: Ref<HTMLElement>;
}

function Bar(props: BarProps): JSX.Element {
  const { choice, count, onOpen, onClear, onAll, finding, height } = props;
  return (
    <S.Bar ref={height} aria-label={C.region} data-choice-bar="">
      <S.Count>{count}</S.Count>
      <S.Actions>
        {choice.may.enrol ? <Button onClick={() => onOpen('give')}>{GIVE_COPY.give}</Button> : null}
        {choice.may.group ? (
          <Button variant="secondary" onClick={() => onOpen('group')}>
            {C.group}
          </Button>
        ) : null}
      </S.Actions>
      {onAll === null ? null : (
        <Button variant="tertiary" loading={finding} onClick={onAll}>
          {C.all}
        </Button>
      )}
      <Button variant="tertiary" onClick={onClear}>
        {C.clear}
      </Button>
    </S.Bar>
  );
}

interface OnPage {
  /** Null for a viewer who may do nothing with several. */
  choice: Choice | null;
  pageIds: string[];
}

/** Clears the choice and then, as the bar is gone, hands the focus on. */
function useLeave(choice: Choice | null, open: Open, onLeft: () => void): () => void {
  const leaving = useRef(false);
  const empty = !choice?.chosen.size;
  useEffect(() => {
    if (leaving.current && empty && open === null) {
      leaving.current = false;
      onLeft();
    }
  });
  return () => {
    leaving.current = true;
    choice?.clear();
  };
}

export interface ChoiceBarProps extends OnPage {
  /** The whole list, as it is filtered. Null while the page shows all of it. */
  all: From | null;
  /** Where the focus goes when the bar is gone. */
  onLeft: () => void;
  /** Watches how tall the bar is, for the room a phone keeps under the list. */
  height: Ref<HTMLElement>;
}

/** What is open for the chosen: their courses, or their group. */
function Opened({ open, chosen, onClose }: { open: Open } & ChosenDialogProps) {
  if (open === null) {
    return null;
  }
  return open === 'give' ? (
    <GiveDialog people={chosen} onClose={onClose} />
  ) : (
    <AddChosenToGroup chosen={chosen} onClose={onClose} />
  );
}

/** The bar for the chosen, and the two things it can do with them. */
export function ChoiceBar({ choice, pageIds, all, onLeft, height }: ChoiceBarProps) {
  const [open, setOpen] = useState<Open>(null);
  const everyone = useEveryone((found) => choice?.add(found));
  const leave = useLeave(choice, open, onLeft);
  if (choice === null) {
    return null;
  }
  const close = (allDone: boolean): void => {
    setOpen(null);
    if (allDone) {
      leave();
    }
  };
  const { chosen } = choice;
  return (
    <>
      {chosen.size === 0 ? null : (
        <Bar
          choice={choice}
          count={countText(chosen, pageIds)}
          onOpen={setOpen}
          onClear={leave}
          onAll={all && (() => everyone.ask(all))}
          finding={everyone.busy}
          height={height}
        />
      )}
      <Opened open={open} chosen={chosen} onClose={close} />
      {everyone.problem === null ? null : (
        <Problem title={C.all} text={everyone.problem} onClose={everyone.forget} />
      )}
    </>
  );
}

/** Under the list: room for the bar of a phone, and the count said to a screen reader. */
export function ChoiceEnd({ choice, pageIds, room }: OnPage & { room: number }) {
  if (choice === null) {
    return null;
  }
  return (
    <>
      {choice.chosen.size === 0 ? null : <S.Room style={{ height: room }} />}
      <VisuallyHidden role="status">{countText(choice.chosen, pageIds)}</VisuallyHidden>
    </>
  );
}
