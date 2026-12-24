'use client';

import { styled } from '@mui/material/styles';
import {
  AlertIcon,
  Button,
  ClockIcon,
  EmptyState,
  SkeletonGroup,
  SkeletonPresets,
} from '@open-lms/maker-ui';
import { useRouter } from 'next/navigation';
import { Suspense, use, type JSX } from 'react';
import type { ActivityResult } from './activity';
import { ActivityItem } from './ActivityItem';
import { HOME_COPY } from './home-copy';

const List = styled('ul')({ margin: 0, padding: 0, listStyle: 'none' });

function Failed(): JSX.Element {
  const router = useRouter();
  return (
    <div role="alert">
      <EmptyState
        icon={<AlertIcon />}
        title={HOME_COPY.activityFailedTitle}
        body={HOME_COPY.activityFailedBody}
        action={
          <Button variant="secondary" onClick={(): void => router.refresh()}>
            Try again
          </Button>
        }
      />
    </div>
  );
}

function Loaded(props: { result: Promise<ActivityResult>; now: Date | null }): JSX.Element {
  const result = use(props.result);
  if (result.kind === 'failed') {
    return <Failed />;
  }
  if (result.rows.length === 0) {
    return (
      <EmptyState
        icon={<ClockIcon />}
        title={HOME_COPY.auditEmptyTitle}
        body={HOME_COPY.auditEmptyBody}
      />
    );
  }
  return (
    <List>
      {result.rows.map((row) => (
        <ActivityItem key={row.id} row={row} now={props.now} />
      ))}
    </List>
  );
}

/** The newest changes in the organisation, from the audit log, while the rest of Home is up. */
export function ActivityList(props: {
  result: Promise<ActivityResult>;
  now: Date | null;
}): JSX.Element {
  const waiting = (
    <SkeletonGroup loading label="recent activity" fallback={<SkeletonPresets.ListRows />}>
      {null}
    </SkeletonGroup>
  );
  return (
    <Suspense fallback={waiting}>
      <Loaded {...props} />
    </Suspense>
  );
}
