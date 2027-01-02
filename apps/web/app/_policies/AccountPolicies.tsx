'use client';

import { styled } from '@mui/material/styles';
import type { MyCompanyPolicy } from '@open-lms/contracts';
import { Button } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { Head, List, Words } from '../_lms/list-styles';
import { ActionLink, VisuallyHidden } from '../admin/_ui/parts';
import { acceptedText, GATE, MINE } from './copy';
import { PolicyDialog, usePolicyReader } from './PolicyDialog';
import { useDayText } from './useDayText';

const Row = styled('li')(({ theme }) => ({
  ...theme.typography.body,
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr) auto',
  alignItems: 'center',
  gap: theme.maker.space.md,
  padding: '14px 22px',
  [theme.breakpoints.down('sm')]: { padding: 14 },
}));

/** For Settings > Your account: the company's policies, and when this person accepted them. */
export function AccountPolicies({ items }: { items: readonly MyCompanyPolicy[] }): JSX.Element {
  const reader = usePolicyReader();
  const dayOf = useDayText({ dayFirst: true });
  return (
    <section aria-label={MINE.title}>
      <Head>
        <h2>{MINE.title}</h2>
      </Head>
      <List>
        {items.map((policy) => (
          <Row key={policy.id}>
            <Words>
              <strong>{policy.title}</strong>
              {policy.acceptedAt === null ? null : <span>{acceptedText(policy, dayOf)}</span>}
            </Words>
            {policy.url?.startsWith('https://') ? (
              <ActionLink href={policy.url} target="_blank" rel="noopener noreferrer">
                {MINE.read}
                <VisuallyHidden>
                  {policy.title} {GATE.opens}
                </VisuallyHidden>
              </ActionLink>
            ) : (
              <Button variant="secondary" onClick={() => reader.read(policy)}>
                {MINE.read}
                <VisuallyHidden>{policy.title}</VisuallyHidden>
              </Button>
            )}
          </Row>
        ))}
      </List>
      <PolicyDialog reader={reader} />
    </section>
  );
}
