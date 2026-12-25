'use client';

import { Button } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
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
}

function Bar({ choice, count, onOpen }: BarProps): JSX.Element {
  return (
    <S.Bar aria-label={C.region}>
      <S.Count>{count}</S.Count>
      <S.Actions>
        {choice.may.enrol ? <Button onClick={() => onOpen('enrol')}>{C.enrol}</Button> : null}
        {choice.may.group ? (
          <Button variant="secondary" onClick={() => onOpen('group')}>
            {C.group}
          </Button>
        ) : null}
      </S.Actions>
      <Button variant="tertiary" onClick={choice.clear}>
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

/** The bar for the chosen, and the two things it can do with them. */
export function ChoiceBar({ choice, pageIds }: OnPage): JSX.Element | null {
  const [open, setOpen] = useState<Open>(null);
  if (choice === null) {
    return null;
  }
  const close = (allDone: boolean): void => {
    setOpen(null);
    if (allDone) {
      choice.clear();
    }
  };
  const { chosen } = choice;
  const Chosen = open === 'enrol' ? EnrollChosen : AddChosenToGroup;
  return (
    <>
      {chosen.size === 0 ? null : (
        <Bar choice={choice} count={countText(chosen, pageIds)} onOpen={setOpen} />
      )}
      {open === null ? null : <Chosen chosen={chosen} onClose={close} />}
    </>
  );
}

/** Under the list: room for the bar of a phone, and the count said to a screen reader. */
export function ChoiceEnd({ choice, pageIds }: OnPage): JSX.Element | null {
  if (choice === null) {
    return null;
  }
  return (
    <>
      {choice.chosen.size === 0 ? null : <S.Room />}
      <VisuallyHidden role="status">{countText(choice.chosen, pageIds)}</VisuallyHidden>
    </>
  );
}
