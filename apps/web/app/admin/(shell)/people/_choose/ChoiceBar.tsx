'use client';

import { Button } from '@open-lms/maker-ui';
import { useEffect, useRef, useState, type JSX, type Ref } from 'react';
import { VisuallyHidden } from '../../../_ui/parts';
import { AddChosenToGroup } from './AddChosenToGroup';
import { countText } from './choice';
import { CHOOSE_COPY as C } from './copy';
import { EnrollChosen } from './EnrollChosen';
import * as S from './styles';
import type { Choice } from './useChoice';

type Open = 'enrol' | 'group' | null;

interface BarProps {
  choice: Choice;
  count: string;
  onOpen: (open: Open) => void;
  onClear: () => void;
  height: Ref<HTMLElement>;
}

function Bar({ choice, count, onOpen, onClear, height }: BarProps): JSX.Element {
  return (
    <S.Bar ref={height} aria-label={C.region} data-choice-bar="">
      <S.Count>{count}</S.Count>
      <S.Actions>
        {choice.may.enrol ? <Button onClick={() => onOpen('enrol')}>{C.enrol}</Button> : null}
        {choice.may.group ? (
          <Button variant="secondary" onClick={() => onOpen('group')}>
            {C.group}
          </Button>
        ) : null}
      </S.Actions>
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
  /** Where the focus goes when the bar is gone. */
  onLeft: () => void;
  /** Watches how tall the bar is, for the room a phone keeps under the list. */
  height: Ref<HTMLElement>;
}

/** The bar for the chosen, and the two things it can do with them. */
export function ChoiceBar({ choice, pageIds, onLeft, height }: ChoiceBarProps) {
  const [open, setOpen] = useState<Open>(null);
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
  const Chosen = open === 'enrol' ? EnrollChosen : AddChosenToGroup;
  return (
    <>
      {chosen.size === 0 ? null : (
        <Bar
          choice={choice}
          count={countText(chosen, pageIds)}
          onOpen={setOpen}
          onClear={leave}
          height={height}
        />
      )}
      {open === null ? null : <Chosen chosen={chosen} onClose={close} />}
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
