'use client';

import type { McpSettings } from '@open-lms/contracts';
import { ConfirmDialog, Notice } from '@open-lms/maker-ui';
import { AccessCards } from './AccessCards';
import { ServerOff } from './ServerOff';
import { LABELS, usePreferences, type Setting } from './preferences';

const providers = ['chatgpt', 'claude'] as const;

const NAMES = { ...LABELS, enabled: 'assistants', write: 'creating drafts' };

function consequence(key: Setting, current: McpSettings) {
  const on = !current[key];
  if (key === 'enabled') {
    const restored = providers.filter((id) => current[id]).map((id) => LABELS[id]);
    return on
      ? (restored.join(' and ') || 'Neither') + ' will regain access.'
      : 'Both will lose access. Your choice for each will be kept.';
  }
  if (key === 'write') {
    return on
      ? 'People who manage courses can ask an assistant to start a draft. A person still publishes it. With Creatium connected, they can also ask for whole courses. That spends your company’s Creatium tokens, and Creatium puts each lesson at a link that anyone who has it can open, before anyone checks it. Anyone already connected has to connect again.'
      : 'Assistants will only read. Drafts they made stay.';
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
          title={verb + ' ' + NAMES[asked] + '?'}
          message={consequence(asked, current)}
          confirmLabel={verb}
          onClose={() => setAsked(null)}
          onConfirm={() => void confirm()}
        />
      )}
    </>
  );
}
