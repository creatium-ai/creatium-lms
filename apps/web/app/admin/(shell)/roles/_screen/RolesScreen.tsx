'use client';

import { Button, Notice, PageHeader } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { PageStack } from '../../../_ui/parts';
import { useFileExport } from '../../../_ui/useFileExport';
import type { Viewer } from '../../people/_person/rules';
import * as C from '../_copy/screen';
import type { RolesView } from '../_state/load';
import { ROLES_PATH, showsUnits } from '../_state/address';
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
  const { busy, problem, run } = useFileExport(`${ROLES_PATH}/export`, 'role-assignments');
  const mayExport = viewer.permissions.includes('roles.manage');
  return (
    <PageStack>
      <PageHeader
        title={C.TITLE}
        description={C.DESCRIPTION}
        actions={
          mayExport ? (
            <Button variant="secondary" onClick={run} loading={busy}>
              {C.EXPORT}
            </Button>
          ) : null
        }
      />
      {mayExport && problem ? (
        <Notice tone="warning" role="alert">
          {C.EXPORT_PROBLEMS[problem]}
        </Notice>
      ) : null}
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
