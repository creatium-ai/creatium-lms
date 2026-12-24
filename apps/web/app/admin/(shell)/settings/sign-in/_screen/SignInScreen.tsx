'use client';

import { PageHeader } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { Folds } from '../../../../_ui/Fold';
import { PageStack } from '../../../../_ui/parts';
import { SettingsTabs } from '../../../../_ui/settings';
import { INTRO } from '../_copy/screen';
import type { SignInView } from '../_state/load';
import { AddWay } from './AddWay';
import { MappingsCard } from './MappingsCard';
import { ProvidersCard } from './ProvidersCard';
import * as S from './styles';
import { SyncCard } from './SyncCard';

export interface SignInScreenProps {
  /** The page's name, as the menu has it. */
  title: string;
  view: SignInView;
}

/** The sign-in settings: the ways to sign in, then a closed row for each thing to set up. */
export function SignInScreen({ title, view }: SignInScreenProps): JSX.Element {
  return (
    <PageStack>
      <PageHeader tabs={<SettingsTabs current="sign-in" />} title={title} description={INTRO} />
      <S.Cards>
        <ProvidersCard ways={view.ways} />
        <Folds>
          {view.mappings ? <MappingsCard view={view.mappings} /> : null}
          {view.sync ? <SyncCard view={view.sync} /> : null}
          <AddWay ways={view.ways} />
        </Folds>
      </S.Cards>
    </PageStack>
  );
}
