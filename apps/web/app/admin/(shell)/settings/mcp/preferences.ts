'use client';

import type { McpSettings, UpdateMcpSettings } from '@open-lms/contracts';
import { useRef, useState } from 'react';
import { saveMcp } from './actions';

export const LABELS = {
  enabled: 'Assistants',
  chatgpt: 'ChatGPT',
  claude: 'Claude',
  write: 'Create drafts',
};
export type Setting = keyof typeof LABELS;
const ERRORS = {
  conflict: 'Another admin changed these settings. Reload to see the latest version.',
  refused: 'Access has changed. Reload to check your permissions and server settings.',
  failed: 'We could not confirm the change. Reload to check the current settings.',
};
function changes(
  { enabled, chatgpt, claude, write, version }: McpSettings,
  key: Setting,
): UpdateMcpSettings {
  const now = { enabled, chatgpt, claude, write };
  return { ...now, version, [key]: !now[key] };
}

export function usePreferences(settings: McpSettings) {
  const [current, setCurrent] = useState(settings);
  const [asked, setAsked] = useState<Setting | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sending = useRef(false);
  async function confirm() {
    if (!asked || sending.current) {
      return;
    }
    sending.current = true;
    setBusy(true);
    try {
      const result = await saveMcp(changes(current, asked));
      if (result.kind === 'saved') {
        setCurrent(result.settings);
      } else {
        setError(ERRORS[result.kind]);
      }
    } catch {
      setError(ERRORS.failed);
    } finally {
      setBusy(false);
      sending.current = false;
      setAsked(null);
    }
  }
  return { current, asked, setAsked, busy, error, confirm };
}
export type Preferences = ReturnType<typeof usePreferences>;
