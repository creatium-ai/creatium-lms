'use client';

import type { McpSettings } from '@open-lms/contracts';
import { ConfirmDialog, Notice } from '@open-lms/maker-ui';
import { AccessCards } from './AccessCards';
import { Access } from './AccessCards.styles';
import { consequence } from './consequence';
import { GroupsCard } from './GroupsCard';
import { isOn, labelOf, usePreferences } from './preferences';
import { ServerOff } from './ServerOff';

export function Controls({ settings }: { settings: McpSettings }) {
  const state = usePreferences(settings);
  const { current, asked, error, busy, confirm, setAsked } = state;
  const verb = asked && isOn(current, asked) ? 'Turn off' : 'Turn on';
  return (
    <>
      {error ? (
        <Notice tone="warning">
          <span role="alert">{error}</span> <a href="/admin/settings/mcp">Reload</a>
        </Notice>
      ) : null}
      {current.serverEnabled ? (
        <Access>
          <AccessCards {...state} />
          <GroupsCard {...state} />
        </Access>
      ) : (
        <ServerOff />
      )}
      {asked && (
        <ConfirmDialog
          open
          loading={busy}
          title={verb + ' ' + (asked === 'enabled' ? 'assistants' : labelOf(asked)) + '?'}
          message={consequence(asked, current)}
          confirmLabel={verb}
          onClose={() => setAsked(null)}
          onConfirm={() => void confirm()}
        />
      )}
    </>
  );
}
