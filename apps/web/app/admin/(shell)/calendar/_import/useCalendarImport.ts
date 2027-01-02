'use client';

import { CALENDAR_CHANGED_SINCE, type CalendarImportCheck } from '@open-lms/contracts';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { refreshAfterChange } from '../../../../_update/old-page';
import { bytesOf, refusal, type Refused } from '../../people/_import/send';
import type { Changes } from '../../settings/sign-in/_screen/useChanges';
import { fieldId } from '../_screen/useEvent';
import {
  audienceOf,
  FIELDS,
  type AudienceChange,
  type AudienceDraft,
  type DraftErrors,
} from '../_state/check';
import { doneText, problemText } from './copy';
import { sendCheck, sendImport } from './send';

export interface Seen {
  name: string;
  bytes: Blob;
  check: CalendarImportCheck;
}
type Busy = 'checking' | 'importing' | null;

const EVERYONE: AudienceDraft = { who: 'everyone', chosen: [], course: null };

/** Who the new events are for, as it is being chosen. */
function useAudience() {
  const [draft, setDraft] = useState(EVERYONE);
  const [errors, setErrors] = useState<DraftErrors>({});
  const set = (change: AudienceChange): void => {
    setErrors({});
    setDraft((now) => ({ ...now, ...change }));
  };
  const checked = () => {
    const audience = audienceOf(draft);
    if (!audience.ok) {
      setErrors(audience.errors);
      const first = FIELDS.find((name) => audience.errors[name]) ?? 'who';
      document.getElementById(fieldId(first))?.focus();
      return null;
    }
    return audience.value;
  };
  /** Nothing is chosen in advance where the file leaves open who an event here is for. */
  const begin = ({ unclear }: CalendarImportCheck): void => {
    setErrors({});
    setDraft((now) => {
      if (unclear.count > 0) {
        return { ...EVERYONE, who: null };
      }
      return now.who === null ? EVERYONE : now;
    });
  };
  return { form: { draft, errors, set }, checked, begin };
}

/** One thing at a time is sent, and nothing more is heard of it once the dialog is gone. */
function useSending() {
  const [busy, setBusy] = useState<Busy>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const sending = useRef<AbortController | null>(null);
  useEffect(() => () => sending.current?.abort(), []);
  const during = async (what: Busy, work: (signal: AbortSignal) => Promise<void>) => {
    if (sending.current) {
      return;
    }
    const here = new AbortController();
    sending.current = here;
    setBusy(what);
    setProblem(null);
    await work(here.signal);
    sending.current = null;
    setBusy(null);
  };
  return { busy, problem, setProblem, during };
}

const hasPath = ({ problems }: Refused, path: string): boolean => problems.includes(path);

/** The file that was chosen last, with what it would do. */
function useSeen(
  { setProblem, during }: ReturnType<typeof useSending>,
  begin: (check: CalendarImportCheck) => void,
) {
  const [seen, setSeen] = useState<Seen | null>(null);
  const look = async (name: string, bytes: Blob, signal: AbortSignal): Promise<void> => {
    const end = await sendCheck(bytes, signal);
    setSeen(end.ok ? { name, bytes, check: end.answer } : null);
    if (end.ok) {
      begin(end.answer);
    } else {
      setProblem(problemText(end, false));
    }
  };
  const choose = (file: File): Promise<void> =>
    during('checking', async (signal) => {
      const bytes = await bytesOf(file);
      if (bytes) {
        await look(file.name, bytes, signal);
      } else {
        setProblem(problemText(refusal('file_unreadable'), false));
      }
    });
  const again = (): void => {
    setProblem(null);
    setSeen(null);
  };
  return { seen, look, choose, again };
}

/** Reading a file, showing what it would do, and doing it. */
export function useCalendarImport(changes: Changes, onClose: () => void) {
  const router = useRouter();
  const { form, checked, begin } = useAudience();
  const sending = useSending();
  const { seen, look, choose, again } = useSeen(sending, begin);
  const { busy, problem, setProblem, during } = sending;

  const save = async (): Promise<void> => {
    // Nobody is asked who it is for when no new event needs it.
    const isAsked = seen !== null && seen.check.counts.new > seen.check.counts.following;
    const audience = isAsked ? checked() : undefined;
    if (!seen || audience === null) {
      return;
    }
    await during('importing', async (signal) => {
      const { name, bytes, check } = seen;
      const end = await sendImport(bytes, signal, { seen: check.key, audience });
      if (end.ok) {
        changes.say({ tone: 'done', text: doneText(end.answer) });
        refreshAfterChange(router);
        onClose();
        return;
      }
      if (hasPath(end, CALENDAR_CHANGED_SINCE)) {
        await look(name, bytes, signal);
      }
      setProblem((now) => now ?? problemText(end, true));
    });
  };
  return { busy, problem, seen, form, choose, save, again };
}
export type CalendarImportRun = ReturnType<typeof useCalendarImport>;
