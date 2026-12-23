'use client';

import { EmptyState, PageHeader } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { ADMIN_SECTIONS, entryByKey } from '../_menu/menu';
import { AdminIcon } from './AdminIcon';
import { Eyebrow } from './home-styles';
import { Card, PageStack } from './parts';
import type { ShellEntry } from './shell-model';

/** Above a settings page's heading: that it is a part of Settings, and which. */
export function SettingsPlace({ current }: { current: string }): JSX.Element {
  return <Eyebrow>{`${ADMIN_SECTIONS.settings.label} · ${entryByKey(current).label}`}</Eyebrow>;
}

/** A settings page whose screen comes in a later change: its place, its heading, an empty state. */
export function SettingsPage({ entry }: { entry: ShellEntry }): JSX.Element {
  return (
    <PageStack>
      <PageHeader
        breadcrumbs={<SettingsPlace current={entry.key} />}
        title={entry.label}
        description={entry.summary}
      />
      <Card>
        <EmptyState
          icon={<AdminIcon name={entry.icon} />}
          title="This page is not built yet"
          body={`${entry.label} arrives in a later change. Nothing is missing from your account.`}
        />
      </Card>
    </PageStack>
  );
}
