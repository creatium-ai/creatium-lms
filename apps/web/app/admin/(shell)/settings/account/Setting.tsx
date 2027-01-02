'use client';

import type { JSX, ReactNode } from 'react';
import * as S from './styles';

/** One way to sign in: its name, how it stands, and what can be done. */
export function Setting(props: {
  name: string;
  state: ReactNode;
  /** A screen reader hears the state when it changes. */
  live?: boolean;
  children: ReactNode;
}): JSX.Element {
  return (
    <S.Setting>
      <S.Words>
        <S.Name>{props.name}</S.Name>
        <S.State role={props.live ? 'status' : undefined}>{props.state}</S.State>
      </S.Words>
      {props.children}
    </S.Setting>
  );
}
