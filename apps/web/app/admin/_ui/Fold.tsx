'use client';

import { ChevronDownIcon } from '@open-lms/maker-ui';
import { useId, useState, type JSX, type ReactNode } from 'react';
import * as S from './fold-styles';
import { RowTile } from './settings-styles';

export { Folds, Lead } from './fold-styles';

export interface FoldProps {
  title: string;
  /** Drawn on the same tile as in the lists of Settings. */
  icon?: ReactNode;
  /** How things stand, in a word or two, so the row need not be opened to know. */
  state?: string;
  /** Something inside has to be seen. The row opens by itself each time this turns true. */
  alert?: boolean;
  children: ReactNode;
}

function useOpen(alert: boolean): [boolean, (open: boolean) => void] {
  const [open, setOpen] = useState(alert);
  const [before, setBefore] = useState(alert);
  // Set while drawing, not after, so what has to be seen is never drawn closed first.
  if (alert !== before) {
    setBefore(alert);
    setOpen(open || alert);
  }
  return [open, setOpen];
}

/** A row that opens to show the rest. What is inside stays on the page, so nothing typed is lost. */
export function Fold({ title, icon, state, alert = false, children }: FoldProps): JSX.Element {
  const [open, setOpen] = useOpen(alert);
  const id = useId();
  return (
    <S.Fold aria-labelledby={`${id}-title`}>
      <S.Heading>
        <S.Toggle
          type="button"
          aria-expanded={open}
          aria-controls={`${id}-panel`}
          onClick={() => setOpen(!open)}
        >
          {icon ? <RowTile>{icon}</RowTile> : null}
          <S.Title id={`${id}-title`}>{title}</S.Title>
          <S.State>{state}</S.State>
          <S.Turn aria-hidden="true">
            <ChevronDownIcon size={20} />
          </S.Turn>
        </S.Toggle>
      </S.Heading>
      <S.Panel id={`${id}-panel`} hidden={!open}>
        {children}
      </S.Panel>
    </S.Fold>
  );
}
