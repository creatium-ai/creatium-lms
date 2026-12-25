'use client';

import { IconTile, PanelCard, SearchIcon, ShieldIcon, UsersIcon } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { ROLES, VIEWS, WHO_COLUMNS } from './guide.data';
import * as S from './WhoConnects.styles';

const ICONS = { admins: <ShieldIcon />, staff: <UsersIcon />, auditors: <SearchIcon /> };

/**
 * For each role where it finds the link and what it can ask about. On a phone the cells stand
 * under each other; the roles keep it a table for a screen reader then too.
 */
export const WhoConnects = (): JSX.Element => (
  <PanelCard outerSx={{ padding: 0 }}>
    <S.Table role="table" aria-label={VIEWS.who.title}>
      <S.Head role="row">
        {Object.values(WHO_COLUMNS).map((column) => (
          <span key={column} role="columnheader">
            {column}
          </span>
        ))}
      </S.Head>
      {ROLES.map(({ key, who, where, asks }) => (
        <S.Role key={key} role="row">
          <S.Who role="rowheader">
            <IconTile aria-hidden="true">{ICONS[key]}</IconTile>
            {who}
          </S.Who>
          <S.Where role="cell">{where}</S.Where>
          <S.Asks role="cell">{asks}</S.Asks>
        </S.Role>
      ))}
    </S.Table>
  </PanelCard>
);
