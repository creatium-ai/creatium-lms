'use client';

import { useId, type JSX, type ReactNode } from 'react';
import { ProblemCard } from '../../people/_list/ListProblem';
import type { Viewer } from '../../people/_person/rules';
import * as C from '../_copy/screen';
import type { RolesState } from '../_state/address';
import type { HoldersView } from '../_state/load';
import { Allowed } from './Allowed';
import { GiveButton, GiveSearch } from './GiveSearch';
import { HoldersList } from './HoldersList';
import * as P from './panel-styles';
import { Said } from './Said';
import * as S from './styles';
import { useAnnouncement } from './useAnnouncement';
import { useGiving } from './useGiving';

const Column = ({ title, children }: { title: string; children: ReactNode }): JSX.Element => {
  const id = useId();
  return (
    <P.Column aria-labelledby={id}>
      <P.ColumnTitle id={id}>{title}</P.ColumnTitle>
      {children}
    </P.Column>
  );
};

export interface RolePanelProps {
  state: RolesState;
  view: HoldersView;
  viewer: Viewer;
}

/**
 * The role that is picked: what it is for, who has it beside what they can do, and the way to give
 * it. Drawn afresh for each role, so nothing said carries over.
 */
export function RolePanel({ state, view, viewer }: RolePanelProps): JSX.Element {
  const { role } = state;
  const news = useAnnouncement();
  const giving = useGiving(role, viewer);
  return (
    <P.Panel
      title={C.nameOfRole(role)}
      description={C.lineOfRole(role)}
      actions={giving.role ? <GiveButton giving={giving} /> : null}
    >
      <S.Stack>
        <Said text={news.said} leftToDo={news.leftToDo} />
        {giving.block ? <S.Small>{C.BLOCK_COPY[giving.block]}</S.Small> : null}
        {giving.role ? <GiveSearch giving={giving} viewer={viewer} news={news} /> : null}
        <P.Columns>
          <Column title={C.WHO_HAS_IT}>
            {view.kind === 'problem' ? (
              <ProblemCard problem={view.problem} />
            ) : (
              <HoldersList state={state} view={view} viewer={viewer} onDone={news.say} />
            )}
          </Column>
          <Column title={C.WHAT_THEY_CAN}>
            <Allowed role={role} />
          </Column>
        </P.Columns>
      </S.Stack>
    </P.Panel>
  );
}
