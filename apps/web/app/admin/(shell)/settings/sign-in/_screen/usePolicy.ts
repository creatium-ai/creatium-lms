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
function useSave(settings: SignInSettings) {
  const [saved, setCurrent] = useState(settings);
  const current = settings.version > saved.version ? settings : saved;
  const [confirmation, setConfirmation] = useState<{
    key: 'password' | 'adminMfa';
    input: UpdateSignInSettings;
  } | null>(null);
  const [pending, setPending] = useState<Option | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const busy = useRef(false);
  async function save(key: Option, input: UpdateSignInSettings) {
    if (busy.current) {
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
      setConfirmation(null);
      busy.current = false;
      setPending(null);
    }
  }
  return { current, confirmation, setConfirmation, pending, failure, setFailure, save };
}
export function usePolicy(settings: SignInSettings) {
  const { current, confirmation, setConfirmation, pending, failure, setFailure, save } =
    useSave(settings);
  const blocked = pending !== null || confirmation !== null;
  async function change(key: Option, value: boolean) {
    if (blocked) {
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
    if ((key === 'password' && !value) || (key === 'adminMfa' && value)) {
      setFailure(null);
      setConfirmation({ key, input });
      return;
    }
    await save(key, input);
  }
  function confirm() {
    if (confirmation) {
      void save(confirmation.key, confirmation.input);
    }
  }
  function cancel() {
    if (!pending) {
      setConfirmation(null);
    }
  }
  return { current, change, pending, failure, confirmation, confirm, cancel };
}
