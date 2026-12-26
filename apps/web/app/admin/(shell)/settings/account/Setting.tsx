'use client';

import type { JSX, ReactNode } from 'react';
import { RowTile } from '../../../_ui/settings-styles';
import * as S from './styles';

/** One way to sign in: its icon, its name, how it stands, and what can be done. */
export function Setting(props: {
  icon: ReactNode;
  name: string;
  state: ReactNode;
  /** A screen reader hears the state when it changes. */
  live?: boolean;
  children: ReactNode;
}): JSX.Element {
  return (
    <S.Setting>
      <RowTile>{props.icon}</RowTile>
      <S.Words>
        <S.Name>{props.name}</S.Name>
        <S.State role={props.live ? 'status' : undefined}>{props.state}</S.State>
      </S.Words>
      {props.children}
    </S.Setting>
  );
}
