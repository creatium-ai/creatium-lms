'use client';

import type { McpSettings, McpToolGroup, UpdateMcpSettings } from '@open-lms/contracts';
import { useId, useRef, useState } from 'react';
import { useFreshAfterLeaving } from '../../../../_ui/useFreshAfterLeaving';
import { TOOL_GROUPS } from '../../../../_mcp/tool-groups.data';
import { saveMcp, type SaveResult } from './actions';

export const LABELS = {
  enabled: 'Assistants',
  chatgpt: 'ChatGPT',
  claude: 'Claude',
  write: 'Create drafts',
};
/** An assistant, all of them, or what they may do beyond reading. */
export type Setting = keyof typeof LABELS;
/** Whatever has a switch on this page. */
export type Switched = Setting | McpToolGroup;

export const isSetting = (key: Switched): key is Setting => key in LABELS;
export const labelOf = (key: Switched): string =>
  isSetting(key) ? LABELS[key] : TOOL_GROUPS[key].name;
const IN_A_QUESTION: Partial<Record<Switched, string>> = {
  enabled: 'assistants',
  write: 'creating drafts',
};
/** Its name in "Turn on …?" */
export const askedName = (key: Switched): string => IN_A_QUESTION[key] ?? labelOf(key);
export const isOn = (settings: McpSettings, key: Switched): boolean =>
  isSetting(key)
    ? settings[key] === true
    : (settings.groups?.some((group) => group.id === key && group.on) ?? false);

const ERRORS = {
  conflict: 'Another admin changed these settings. Reload to see the latest version.',
  refused: 'Access has changed. Reload to check your permissions and server settings.',
  failed: 'We could not confirm the change. Reload to check the current settings.',
};
const UNCONFIRMED = { kind: 'failed' } as const;

/** Names only the group that is turned: the server can have others that this page doesn't show. */
function changes(settings: McpSettings, key: Switched): UpdateMcpSettings {
  const { enabled, chatgpt, claude, write, version } = settings;
  const kept = { enabled, chatgpt, claude, write, version };
  return isSetting(key)
    ? { ...kept, [key]: !kept[key] }
    : { ...kept, groups: [{ id: key, on: !isOn(settings, key) }] };
}

export function usePreferences(settings: McpSettings) {
  const [current, setCurrent] = useState(settings);
  const [asked, setAsked] = useState<Switched | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sending = useRef(false);
  const reasonId = useId();
  const leaveStale = useFreshAfterLeaving();
  async function confirm() {
    if (!asked || sending.current) {
      return;
    }
    sending.current = true;
    setBusy(true);
    const result = await saveMcp(changes(current, asked)).catch((): SaveResult => UNCONFIRMED);
    setBusy(false);
    sending.current = false;
    setAsked(null);
    if (result.kind === 'saved') {
      setCurrent(result.settings);
      return;
    }
    setError(ERRORS[result.kind]);
    if (result.kind === UNCONFIRMED.kind) {
      leaveStale();
    }
  }
  /** `reasonId`: the line that says why the other switches are blocked while all assistants are off. */
  return { current, asked, setAsked, busy, error, confirm, reasonId };
}
export type Preferences = ReturnType<typeof usePreferences>;
