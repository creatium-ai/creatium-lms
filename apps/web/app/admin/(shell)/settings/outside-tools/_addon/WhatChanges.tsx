'use client';

import { addedTo, type AddonAccess, type AddonUpdate } from '@open-lms/contracts';
import { Notice } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import * as S from '../_screen/styles';
import { changeLines, UPDATE, wantsMore } from './update-copy';

export interface WhatChangesProps {
  update: AddonUpdate;
  asks: AddonAccess;
}

/** How the new file differs from the add-on that is there. What it wants more of comes first. */
export function WhatChanges({ update, asks }: WhatChangesProps): JSX.Element {
  const more = wantsMore(update);
  const lines = changeLines(update, addedTo(asks, update.has), asks.roster !== 'off');
  return (
    <>
      {more === null ? null : <Notice tone="warning">{more}</Notice>}
      {lines.length > 0 ? (
        <div>
          <S.Soft>{UPDATE.changes}</S.Soft>
          <S.Lines aria-label={UPDATE.changes}>
            {lines.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </S.Lines>
        </div>
      ) : null}
      <S.Soft>{UPDATE.stays}</S.Soft>
    </>
  );
}
