import { AlertIcon, EmptyState } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { Card } from '../../../_ui/parts';
import { RetryButton } from '../../../_ui/StateActions';
import { PACKAGE_COPY as C } from './package-copy';

/** In place of an upload while nobody knows which package it would replace. */
export const PackageUnread = (): JSX.Element => (
  <Card>
    <EmptyState
      icon={<AlertIcon />}
      title={C.unreadTitle}
      body={C.unreadBody}
      action={<RetryButton />}
    />
  </Card>
);
