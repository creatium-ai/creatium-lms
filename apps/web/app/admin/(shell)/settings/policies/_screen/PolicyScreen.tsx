'use client';

import type { CompanyPolicy } from '@open-lms/contracts';
import type { JSX } from 'react';
import { SettingsStack } from '../../../../_ui/settings';
import { ChangeNotice } from '../../sign-in/_screen/ChangeNotice';
import * as C from '../_copy';
import type { PeopleView } from '../_state/people';
import { PolicyForm } from './PolicyForm';
import { PolicyPeople } from './PolicyPeople';
import { PolicyTop } from './PolicyTop';
import { usePolicyForm } from './usePolicyForm';

export interface PolicyScreenProps {
  /** Null: a new one. */
  policy: CompanyPolicy | null;
  /** Null for a draft, which nobody can accept. */
  people: PeopleView | null;
}

/** One policy: its words, and who accepted it. */
export function PolicyScreen({ policy, people }: PolicyScreenProps): JSX.Element {
  const form = usePolicyForm(policy);
  return (
    <SettingsStack>
      <PolicyTop title={policy?.title ?? C.ADD} fact={policy ? C.versionText(policy) : undefined} />
      <ChangeNotice changes={form.changes} shown={policy} />
      <PolicyForm form={form} />
      {policy && people ? <PolicyPeople policy={policy} view={people} /> : null}
    </SettingsStack>
  );
}
