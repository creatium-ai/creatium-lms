'use client';

import type { JSX } from 'react';
import { Folds } from '../../../../_ui/Fold';
import { SettingsStack, SettingsTop } from '../../../../_ui/settings';
import type { SignInView } from '../_state/load';
import type { JoiningView } from '../_state/joining';
import { AddWay } from './AddWay';
import { JoiningCard } from './JoiningCard';
import { MappingsCard } from './MappingsCard';
import { ProvidersCard } from './ProvidersCard';
import * as S from './styles';
import { SyncCard } from './SyncCard';

export interface SignInScreenProps {
  view: SignInView;
  /** Null for a person who may not decide about it. */
  joining?: JoiningView | null;
}

/** The Sign-in tab of Settings: a closed row for each thing about signing in. */
export function SignInScreen({ view, joining = null }: SignInScreenProps): JSX.Element {
  return (
    <SettingsStack>
      <SettingsTop current="sign-in" />
      <S.Cards>
        <Folds>
          <ProvidersCard ways={view.ways} />
          {joining ? <JoiningCard view={joining} /> : null}
          {view.mappings ? <MappingsCard view={view.mappings} /> : null}
          {view.sync ? <SyncCard view={view.sync} /> : null}
          <AddWay ways={view.ways} />
        </Folds>
      </S.Cards>
    </SettingsStack>
  );
}
