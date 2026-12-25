'use client';

import type { JSX } from 'react';
import { Folds } from '../../../../_ui/Fold';
import { SettingsStack, SettingsTop } from '../../../../_ui/settings';
import type { SignInView } from '../_state/load';
import { AddWay } from './AddWay';
import { MappingsCard } from './MappingsCard';
import { ProvidersCard } from './ProvidersCard';
import * as S from './styles';
import { SyncCard } from './SyncCard';

/** The Sign-in tab of Settings: a closed row for each thing about signing in. */
export function SignInScreen({ view }: { view: SignInView }): JSX.Element {
  return (
    <SettingsStack>
      <SettingsTop current="sign-in" />
      <S.Cards>
        <Folds>
          <ProvidersCard ways={view.ways} />
          {view.mappings ? <MappingsCard view={view.mappings} /> : null}
          {view.sync ? <SyncCard view={view.sync} /> : null}
          <AddWay ways={view.ways} />
        </Folds>
      </S.Cards>
    </SettingsStack>
  );
}
