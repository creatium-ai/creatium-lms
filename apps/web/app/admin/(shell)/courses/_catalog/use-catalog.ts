import type { CatalogEdit, CatalogSettings } from '@open-lms/contracts';
import { useState } from 'react';
import { draftOf, editOf, isEdited, sameSettings, type Draft } from './model';

const SAVING = 'saving';
const UNKNOWN = 'unknown';
/** They may no longer change it, so there is nothing left to try. */
const REFUSED = 'refused';
export type Status =
  | typeof SAVING
  | typeof UNKNOWN
  | typeof REFUSED
  | 'saved'
  | 'failed'
  /** The last day is missing or over. */
  | 'wrong_day'
  | 'renewed'
  | 'not_renewed';

/** Nothing can be changed while it saves, or once nobody knows what is saved. */
export const isLocked = (status: Status | null): boolean =>
  status === SAVING || status === UNKNOWN || status === REFUSED;

/** What the setting is now, or null when nobody could tell. */
export type CatalogRead = CatalogSettings | typeof REFUSED | null;

export interface CatalogProps {
  courseId: string;
  /** One read by the page. The next read is a new object, also when it says the same. */
  initial: CatalogSettings;
  read: (id: string) => Promise<CatalogRead>;
  /** What is kept now, or null when nobody can say. */
  save: (id: string, change: CatalogEdit) => Promise<CatalogSettings | null>;
  renew: (id: string, was: string) => Promise<CatalogSettings | null>;
}

/** What is saved, and the edit on top of it. */
function useDraft(initial: CatalogSettings) {
  const [draft, setDraft] = useState(() => draftOf(initial));
  const [saved, setSaved] = useState(initial);
  const [status, setStatus] = useState<Status | null>(null);
  const [onPage, setOnPage] = useState(initial);
  const edited = isEdited(draft, saved);
  // Someone else may have changed it. An edit that is not saved yet stays, and Cancel goes back
  // to what is saved now. A save on its way reads the outcome itself.
  if (initial !== onPage) {
    setOnPage(initial);
    if (status !== SAVING) {
      setSaved(initial);
      setDraft(edited ? draft : draftOf(initial));
      const isNews = !sameSettings(initial, saved);
      setStatus(!isNews && (status === 'saved' || status === 'renewed') ? status : null);
    }
  }
  const edit = (change: Partial<Draft>) => {
    setStatus(null);
    setDraft({ ...draft, ...change });
  };
  const keep = (now: CatalogSettings, next: Status) => {
    setSaved(now);
    setDraft(draftOf(now));
    setStatus(next);
  };
  return { draft, saved, edited, status, edit, keep, setSaved, setStatus };
}

type Editing = ReturnType<typeof useDraft>;

async function saveDraft(editing: Editing, { courseId, save, read }: CatalogProps) {
  const { draft, saved, edited, status, keep, setSaved, setStatus } = editing;
  const change = editOf(draft, saved);
  if (status === SAVING || !edited) {
    return;
  }
  if (change === null) {
    setStatus('wrong_day');
    return;
  }
  setStatus(SAVING);
  const confirmed = status === UNKNOWN ? null : await save(courseId, change).catch(() => null);
  const current = confirmed ?? (await read(courseId).catch(() => null));
  if (current === null) {
    setStatus(UNKNOWN);
  } else if (current === REFUSED) {
    keep(saved, REFUSED);
  } else if (isEdited(draft, current)) {
    setSaved(current);
    setStatus('failed');
  } else {
    keep(current, 'saved');
  }
}

async function makeNewCode(editing: Editing, { courseId, renew, read }: CatalogProps) {
  const { saved, status, keep, setStatus } = editing;
  const was = saved.code?.text;
  if (status === SAVING || was === undefined) {
    return;
  }
  setStatus(SAVING);
  const made = await renew(courseId, was).catch(() => null);
  // The answer can get lost after the change, and someone else may have made one.
  const current = made ?? (await read(courseId).catch(() => null));
  if (current === REFUSED) {
    setStatus(REFUSED);
  } else if (current === null || current.code?.text === was) {
    setStatus('not_renewed');
  } else {
    keep(current, current.code ? 'renewed' : 'failed');
  }
}

export function useCatalog(props: CatalogProps) {
  const editing = useDraft(props.initial);
  const { draft, saved, edited, status, edit } = editing;
  return {
    draft,
    saved,
    edited,
    status,
    edit,
    cancel: () => edit(draftOf(saved)),
    submit: () => saveDraft(editing, props),
    makeNew: () => makeNewCode(editing, props),
  };
}

export type CatalogCard = ReturnType<typeof useCatalog>;
