'use client';

import { PageHeader } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { PageStack } from '../../../_ui/parts';
import type { Viewer } from '../../people/_person/rules';
import * as C from '../_copy/screen';
import type { RolesView } from '../_state/load';
import { showsUnits } from '../_state/address';
import { UnitManagers } from '../_units/UnitManagers';
import { MoreAboutRoles } from './Overview';
import { RolePanel } from './RolePanel';
import { RolePicker } from './RolePicker';
import * as S from './styles';

export interface RolesScreenProps {
  view: RolesView;
  viewer: Viewer;
}

/** The roles page: pick a role, see who has it and what they can do, then the details. */
export function RolesScreen({ view, viewer }: RolesScreenProps): JSX.Element {
  const { state, counts, learners } = view;
  // The phone's bar already names the section.
  return (
    <PageStack>
      <PageHeader title={C.TITLE} description={C.DESCRIPTION} />
      <S.Page>
        <RolePicker {...{ state, counts, learners }} />
        <RolePanel key={state.role} state={state} view={view.holders} viewer={viewer} />
        {showsUnits(state) ? (
          <UnitManagers state={state} view={view.unit} viewer={viewer} noUnits={view.noUnits} />
        ) : null}
        <MoreAboutRoles counts={counts} learners={learners} />
      </S.Page>
    </PageStack>
  );
}
