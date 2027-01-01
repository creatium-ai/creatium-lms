import type { CatalogEdit } from '@open-lms/contracts';
import { useState } from 'react';

export const SAVING = 'saving';
export const SAVED = 'saved';
export const FAILED = 'failed';
export const UNKNOWN = 'unknown';
/** They may no longer change it, so there is nothing left to try. */
export const REFUSED = 'refused';
export type Status = typeof SAVING | typeof SAVED | typeof FAILED | typeof UNKNOWN | typeof REFUSED;

/** What the setting is now, or null when nobody could tell. */
export type CatalogRead = boolean | typeof REFUSED | null;

export interface CatalogState {
  enabled: boolean;
}

export interface CatalogProps {
  courseId: string;
  /** One read by the page. The next read is a new object, also when it says the same. */
  initial: CatalogState;
  read: (id: string) => Promise<CatalogRead>;
  save: (id: string, change: CatalogEdit) => Promise<boolean>;
}

/** The setting as this page last read it, with an edit that is not saved yet. */
function useSetting(initial: CatalogState) {
  const [enabled, setEnabled] = useState(initial.enabled);
  const [saved, setSaved] = useState(initial.enabled);
  const [status, setStatus] = useState<Status | null>(null);
  const [onPage, setOnPage] = useState(initial);
  // Someone else may have changed it. An edit that is not saved yet stays, and Cancel goes back
  // to what is saved now. A save on its way reads the outcome itself.
  if (initial !== onPage) {
    setOnPage(initial);
    if (status !== SAVING) {
      setSaved(initial.enabled);
      setEnabled(enabled === saved ? initial.enabled : enabled);
      setStatus(status === SAVED && initial.enabled === saved ? status : null);
    }
  }
  return { enabled, saved, status, setEnabled, setSaved, setStatus };
}

export function useCatalog({ courseId, initial, save, read }: CatalogProps) {
  const { enabled, saved, status, setEnabled, setSaved, setStatus } = useSetting(initial);
  const edit = (value: boolean) => {
    setStatus(null);
    setEnabled(value);
  };
  const submit = async () => {
    if (status === SAVING || saved === enabled) {
      return;
    }
    setStatus(SAVING);
    const confirmed =
      status !== UNKNOWN && (await save(courseId, { enabled, was: saved }).catch(() => false));
    const current = confirmed ? enabled : await read(courseId).catch(() => null);
    if (current === null) {
      setStatus(UNKNOWN);
      return;
    }
    if (current === REFUSED) {
      setEnabled(saved);
      setStatus(REFUSED);
      return;
    }
    setSaved(current);
    setStatus(current === enabled ? SAVED : FAILED);
  };
  return { enabled, saved, status, edit, submit };
}
