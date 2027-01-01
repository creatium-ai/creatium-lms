'use client';

import type { CommunitySettings } from '@open-lms/contracts';
import { ConfirmDialog, SectionCard, Switch } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { turnCommunity } from './actions';
import { Failed } from './Failed';
import { useAsked } from './useAsked';

const NAME = 'Community';
const WHO =
  'People ask questions, share what helps, and reply to each other. It is in the top menu.';
const TURN_ON = {
  title: 'Turn on Community?',
  message:
    'Everybody in the company can read and write posts, with their name. You can remove posts, close them and pin up to three.',
  confirmLabel: 'Turn on',
};
const TURN_OFF = {
  title: 'Turn off Community?',
  message: 'Nobody can read or write posts then. They are kept, and come back if you turn it on.',
  confirmLabel: 'Turn off',
};

export function OnOff({ settings }: { settings: CommunitySettings }): JSX.Element {
  const { enabled, version } = settings;
  const { asked, ask, busy, error, confirm } = useAsked(() =>
    turnCommunity({ enabled: !enabled, version }),
  );
  return (
    <>
      <Failed error={error} />
      <SectionCard
        title={NAME}
        description={WHO}
        actions={
          <Switch
            aria-label={NAME}
            checked={enabled}
            disabled={busy || error !== null}
            onChange={() => ask(true)}
          />
        }
      />
      <ConfirmDialog
        open={asked}
        loading={busy}
        {...(enabled ? TURN_OFF : TURN_ON)}
        onClose={() => ask(false)}
        onConfirm={confirm}
      />
    </>
  );
}
