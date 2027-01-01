'use client';

import type { MessageSettings } from '@open-lms/contracts';
import { ConfirmDialog, SectionCard, Switch } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { turnMessages } from './actions';
import { Failed } from './Failed';
import { useAsked } from './useAsked';

const NAME = 'Messages between people';
const WHO =
  'People who share a course can write to each other. So can a person and their team manager, or whoever runs their course.';
const TURN_ON = {
  title: 'Turn on messages?',
  message:
    'Everybody is on from the start, and can turn messages off for themselves. People in a course can find each other’s names. You can’t read what people write. You only see a message that somebody reports.',
  confirmLabel: 'Turn on',
};
const TURN_OFF = {
  title: 'Turn off messages?',
  message:
    'Nobody can read or write messages then. They are kept, and come back if you turn it on.',
  confirmLabel: 'Turn off',
};

export function OnOff({ settings }: { settings: MessageSettings }): JSX.Element {
  const { enabled, version } = settings;
  const { asked, ask, busy, error, confirm } = useAsked(() =>
    turnMessages({ enabled: !enabled, version }),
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
