'use client';

import { COMPANY_POLICY_LIMITS, type CompanyPolicySummary } from '@open-lms/contracts';
import { Button, EmptyState, FileIcon, Lozenge, PlusIcon } from '@open-lms/maker-ui';
import { useRouter } from 'next/navigation';
import type { JSX } from 'react';
import { useDayText } from '../../../../../_policies/useDayText';
import type { ListProblem } from '../../../../_list/problem';
import { ProblemCard } from '../../../../_list/ProblemCard';
import { SettingsPageTop, SettingsStack } from '../../../../_ui/settings';
import type { ShellEntry } from '../../../../_ui/shell-model';
import * as Rows from '../../sign-in/_screen/styles';
import * as C from '../_copy';
import * as S from './styles';

type View = { items: readonly CompanyPolicySummary[] } | { problem: ListProblem };

function PolicyRow({ policy }: { policy: CompanyPolicySummary }): JSX.Element {
  const isAsked = C.isAsked(policy);
  const dayOf = useDayText({ dayFirst: true });
  return (
    <Rows.Row>
      <Rows.TokenText>
        <S.PolicyLink href={C.policyPath(policy.id)}>{policy.title}</S.PolicyLink>
        <Rows.Facts>
          <span>{C.versionText(policy, dayOf)}</span>
          {isAsked ? <span>{C.countText(policy)}</span> : null}
        </Rows.Facts>
      </Rows.TokenText>
      <Lozenge tone={isAsked ? 'success' : 'neutral'}>{C.stateText(policy)}</Lozenge>
    </Rows.Row>
  );
}

function AddPolicy(): JSX.Element {
  const router = useRouter();
  return (
    <Button startIcon={<PlusIcon />} onClick={() => router.push(C.NEW_PATH)}>
      {C.ADD}
    </Button>
  );
}

/** Settings > Policies: what the company asks people to read, and how many accepted each. */
export function PoliciesScreen({ entry, view }: { entry: ShellEntry; view: View }): JSX.Element {
  if ('problem' in view) {
    return (
      <SettingsStack>
        <SettingsPageTop entry={entry} />
        <ProblemCard rows={C.ROWS} clearHref={entry.path} problem={view.problem} />
      </SettingsStack>
    );
  }
  const { items } = view;
  const isFull =
    items.filter(({ stoppedAt }) => stoppedAt === null).length >= COMPANY_POLICY_LIMITS.policies;
  return (
    <SettingsStack>
      <SettingsPageTop entry={entry} fact={C.LEAD} actions={isFull ? null : <AddPolicy />} />
      <S.ListCard>
        {items.length > 0 ? (
          <Rows.ShortRows aria-label={entry.label}>
            {items.map((policy) => (
              <PolicyRow key={policy.id} policy={policy} />
            ))}
          </Rows.ShortRows>
        ) : (
          <EmptyState icon={<FileIcon />} {...C.EMPTY} />
        )}
      </S.ListCard>
      {isFull ? <S.Soft>{C.FULL}</S.Soft> : null}
    </SettingsStack>
  );
}
