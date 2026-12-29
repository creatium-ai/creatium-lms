'use client';

import type { McpSettings } from '@open-lms/contracts';
import { Button, ConfirmDialog, Notice } from '@open-lms/maker-ui';
import { reloadPage } from '../../../../_lms/leave';
import { AccessCards } from './AccessCards';
import { Access } from './AccessCards.styles';
import { consequence } from './consequence';
import { DraftsCard } from './DraftsCard';
import { GroupsCard } from './GroupsCard';
import { askedName, isOn, usePreferences } from './preferences';
import { ServerOff } from './ServerOff';

function Failed({ error }: { error: string }) {
  return (
    <Notice
      tone="warning"
      action={
        <Button size="sm" variant="secondary" onClick={reloadPage}>
          Reload
        </Button>
      }
    >
      <span role="alert">{error}</span>
    </Notice>
  );
}

export function Controls({ settings }: { settings: McpSettings }) {
  const state = usePreferences(settings);
  const { current, asked, error, busy, confirm, setAsked } = state;
  const verb = asked && isOn(current, asked) ? 'Turn off' : 'Turn on';
  return (
    <>
      {error ? <Failed error={error} /> : null}
      {current.serverEnabled ? (
        <Access>
          <AccessCards {...state} />
          <GroupsCard {...state} />
          <DraftsCard {...state} />
        </Access>
      ) : (
        <ServerOff />
      )}
      {asked && (
        <ConfirmDialog
          open
          loading={busy}
          title={verb + ' ' + askedName(asked, current) + '?'}
          message={consequence(asked, current)}
          confirmLabel={verb}
          onClose={() => setAsked(null)}
          onConfirm={() => void confirm()}
        />
      )}
    </>
  );
}
