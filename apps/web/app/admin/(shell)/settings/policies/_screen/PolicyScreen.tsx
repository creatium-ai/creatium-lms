'use client';

import type { CompanyPolicy } from '@open-lms/contracts';
import { SectionCard } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { PolicyContent } from '../../../../../_policies/PolicyContent';
import { useDayText } from '../../../../../_policies/useDayText';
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
  /** Null for a draft, and for a policy that asks nobody and that nobody accepted. */
  people: PeopleView | null;
}

/** One policy: its words, and who accepted it. */
export function PolicyScreen({ policy, people }: PolicyScreenProps): JSX.Element {
  const form = usePolicyForm(policy);
  const shown = form.stopped ?? policy;
  const dayOf = useDayText({ dayFirst: true });
  return (
    <SettingsStack>
      <PolicyTop
        title={policy?.title ?? C.ADD}
        fact={shown ? C.versionText(shown, dayOf) : undefined}
      />
      <ChangeNotice changes={form.changes} shown={policy} />
      {form.stopped ? (
        <SectionCard title={C.FORM.policy}>
          <PolicyContent content={form.stopped.content} />
        </SectionCard>
      ) : (
        <PolicyForm form={form} />
      )}
      {shown && people ? <PolicyPeople policy={shown} view={people} /> : null}
    </SettingsStack>
  );
}
