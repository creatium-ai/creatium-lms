import type { SignInSettings, UpdateSignInSettings } from '@open-lms/contracts';
import { useState, useRef } from 'react';
import { saveSettings } from '../_actions/settings';
import { METHODS, type ERRORS, type Option } from '../_copy/options';

function update(
  { emailCode, password, google, sso, adminMfa, version }: SignInSettings,
  key: Option,
  value: boolean,
): UpdateSignInSettings {
  return { emailCode, password, google, sso, adminMfa, version, [key]: value };
}
type Failure = { key: Option; reason: keyof typeof ERRORS };
export function usePolicy(settings: SignInSettings) {
  const [current, setCurrent] = useState(settings);
  const [pending, setPending] = useState<Option | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const busy = useRef(false);
  async function change(key: Option, value: boolean) {
    if (busy.current) {
      return;
    }
    const input = update(current, key, value);
    if (!input.password && (current.mfaRequired || input.adminMfa)) {
      setFailure({ key, reason: 'password' });
      return;
    }
    if (!METHODS.some((k) => input[k] && (k === 'password' || current.available[k]))) {
      setFailure({ key, reason: 'last' });
      return;
    }
    busy.current = true;
    setPending(key);
    setFailure(null);
    try {
      const result = await saveSettings(input);
      if (result.kind === 'saved') {
        setCurrent(result.settings);
      } else {
        setFailure({ key, reason: result.kind });
      }
    } catch {
      setFailure({ key, reason: 'failed' });
    } finally {
      busy.current = false;
      setPending(null);
    }
  }
  return { current, change, pending, failure };
}
