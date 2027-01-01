'use client';

import type { JSX } from 'react';
import { Fold, Folds } from '../../../../_ui/Fold';
import { SettingsStack, SettingsTop } from '../../../../_ui/settings';
import type { SignInView } from '../_state/load';
import { AddWay } from './AddWay';
import { TITLE } from '../_copy/domain-join';
import { NOT_LOADED } from '../_copy/screen';
import { DomainJoinCard } from './DomainJoinCard';
import { Problem } from './Problem';
import { MappingsCard } from './MappingsCard';
import { ProvidersCard } from './ProvidersCard';
import * as S from './styles';
import { SyncCard } from './SyncCard';

function Join({ view }: { view: SignInView['join'] }) {
  if (!view) {
    return null;
  }
  if ('problem' in view) {
    return (
      <Fold title={TITLE} state={NOT_LOADED} alert>
        <Problem problem={view.problem} rows="work email domains" />
      </Fold>
    );
  }
  return <DomainJoinCard key={view.proof} settings={view} />;
}

/** The Sign-in tab of Settings: a closed row for each thing about signing in. */
export function SignInScreen({ view }: { view: SignInView }): JSX.Element {
  return (
    <SettingsStack>
      <SettingsTop current="sign-in" />
      <S.Cards>
        <Folds>
          <ProvidersCard ways={view.ways} />
          <Join view={view.join} />
          {view.mappings ? <MappingsCard view={view.mappings} /> : null}
          {view.sync ? <SyncCard view={view.sync} /> : null}
          <AddWay ways={view.ways} />
        </Folds>
      </S.Cards>
    </SettingsStack>
  );
}
