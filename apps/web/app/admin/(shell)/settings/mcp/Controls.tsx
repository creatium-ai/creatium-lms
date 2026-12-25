'use client';

import type { McpSettings } from '@open-lms/contracts';
import { ConfirmDialog, Notice } from '@open-lms/maker-ui';
import { AccessCards } from './AccessCards';
import { ServerOff } from './ServerOff';
import { LABELS, usePreferences, type Setting } from './preferences';

const providers = ['chatgpt', 'claude'] as const;

function consequence(key: Setting, current: McpSettings) {
  const on = !current[key];
  if (key === 'enabled') {
    const restored = providers.filter((id) => current[id]).map((id) => LABELS[id]);
    return on
      ? (restored.join(' and ') || 'Neither') + ' will regain access.'
      : 'Both will lose access. Your choice for each will be kept.';
  }
  return on
    ? 'Learners can share their own profile, courses and progress with ' +
        LABELS[key] +
        ' after signing in and giving consent.'
    : 'Learners will lose access to their learning data through ' + LABELS[key] + '.';
}

export function Controls({ settings }: { settings: McpSettings }) {
  const state = usePreferences(settings);
  const { current, asked, error, busy, confirm, setAsked } = state;
  const verb = asked && current[asked] ? 'Turn off' : 'Turn on';
  return (
    <>
      {error ? (
        <Notice tone="warning">
          <span role="alert">{error}</span> <a href="/admin/settings/mcp">Reload</a>
        </Notice>
      ) : null}
      {current.serverEnabled ? <AccessCards {...state} /> : <ServerOff />}
      {asked && (
        <ConfirmDialog
          open
          loading={busy}
          title={verb + ' ' + (asked === 'enabled' ? 'assistants' : LABELS[asked]) + '?'}
          message={consequence(asked, current)}
          confirmLabel={verb}
          onClose={() => setAsked(null)}
          onConfirm={() => void confirm()}
        />
      )}
    </>
  );
}
