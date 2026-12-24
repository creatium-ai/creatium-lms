'use client';

import { PageHeader } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { PageStack } from '../../../_ui/parts';
import type { Viewer } from '../../people/_person/rules';
import * as C from '../_copy/screen';
import type { RolesView } from '../_state/load';
import { UnitManagers } from '../_units/UnitManagers';
import { HoldersCard } from './HoldersCard';
import { MoreAboutRoles } from './Overview';
import { RoleCards } from './RoleCards';
import * as S from './styles';

export interface RolesScreenProps {
  view: RolesView;
  viewer: Viewer;
}

/** The roles page: a card per role, who holds each and how to change it, then the details. */
export function RolesScreen({ view, viewer }: RolesScreenProps): JSX.Element {
  // The phone's bar already names the section.
  return (
    <PageStack>
      <PageHeader title={C.TITLE} description={C.DESCRIPTION} />
      <S.Page>
        <RoleCards counts={view.counts} learners={view.learners} />
        <HoldersCard state={view.state} counts={view.counts} view={view.holders} viewer={viewer} />
        <UnitManagers state={view.state} view={view.unit} viewer={viewer} noUnits={view.noUnits} />
        <MoreAboutRoles counts={view.counts} learners={view.learners} />
      </S.Page>
    </PageStack>
  );
}
