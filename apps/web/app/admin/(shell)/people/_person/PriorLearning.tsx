'use client';

import type { PersonPriorLearning } from '@open-lms/contracts';
import { Button } from '@open-lms/maker-ui';
import { useRouter } from 'next/navigation';
import { useId, useState, type JSX } from 'react';
import { PRIOR, stateText } from '../../../../_prior-learning/copy';
import { Given } from '../../../../_prior-learning/Details';
import { refreshAfterChange } from '../../../../_update/old-page';
import * as L from './layout';
import type { PriorLearningView } from './prior-learning';
import { PriorReview } from './PriorReview';
import { GroupItem, PlainList, Small, Stack, Title } from './styles';

interface CertificatesProps extends PersonPriorLearning {
  personId: string;
}

function Certificates({ personId, items, canReview }: CertificatesProps): JSX.Element {
  const router = useRouter();
  const [openedId, setOpenedId] = useState<string | null>(null);
  const opened = items.find(({ id }) => id === openedId);
  return (
    <Stack>
      <PlainList aria-label={PRIOR.title}>
        {items.map((item) => (
          <GroupItem key={item.id}>
            <Title>{item.title}</Title>
            <Small>
              <Given item={item} /> • {stateText(item)}
            </Small>
            <Button
              variant="tertiary"
              size="sm"
              aria-label={`Open ${item.title}`}
              onClick={() => setOpenedId(item.id)}
            >
              {PRIOR.open}
            </Button>
          </GroupItem>
        ))}
      </PlainList>
      {opened ? (
        <PriorReview
          key={opened.id}
          personId={personId}
          item={opened}
          canReview={canReview}
          onChanged={() => refreshAfterChange(router)}
          onClose={() => setOpenedId(null)}
        />
      ) : null}
    </Stack>
  );
}

interface PriorLearningProps {
  personId: string;
  /** Without one nothing is shown. */
  view?: PriorLearningView | null;
}

/** The certificates a person earned elsewhere, apart from the courses they have here. */
export function PriorLearning({ personId, view }: PriorLearningProps): JSX.Element | null {
  const title = useId();
  if (!view) {
    return null;
  }
  return (
    <L.Block aria-labelledby={title}>
      <L.BlockTitle id={title}>{PRIOR.title}</L.BlockTitle>
      {view.kind === 'given' ? (
        <Certificates personId={personId} {...view} />
      ) : (
        <Small role="status">{PRIOR.failed}</Small>
      )}
    </L.Block>
  );
}
