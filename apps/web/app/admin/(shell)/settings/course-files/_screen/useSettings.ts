'use client';

import type { CourseBackupSettings, CourseBackupSettingsBody } from '@open-lms/contracts';
import { useState } from 'react';
import { useFreshAfterLeaving } from '../../../../../_ui/useFreshAfterLeaving';
import { reasonText } from '../../sign-in/_copy/reasons';
import { saveBackupsAction } from '../_actions';
import { DEFAULT_KEEP, SETTINGS, type Often } from '../_copy';
import type { SaveResult } from '../_save';

export interface Draft {
  often: Often;
  keep: number;
}
interface Said {
  ok: boolean;
  text: string;
}

const draftOf = ({ every, keep }: CourseBackupSettings): Draft => ({
  often: every ?? 'off',
  keep: keep ?? DEFAULT_KEEP,
});
const bodyOf = ({ often, keep }: Draft): CourseBackupSettingsBody => ({
  every: often === 'off' ? null : often,
  keep,
});
/** The number says nothing while it is off. */
const isSame = (one: Draft, other: Draft): boolean =>
  one.often === other.often && (one.often === 'off' || one.keep === other.keep);

const LOST: SaveResult = { kind: 'refused', reason: 'unreachable', requestId: null };

/** What is chosen, and saving it with a press: turning it on makes files of every course. */
export function useSettings(loaded: CourseBackupSettings) {
  const [saved, setSaved] = useState(loaded);
  const [draft, setDraft] = useState(() => draftOf(loaded));
  const [isSaving, setSaving] = useState(false);
  const [said, setSaid] = useState<Said | null>(null);
  const leaveStale = useFreshAfterLeaving();

  const save = async (): Promise<void> => {
    setSaving(true);
    setSaid(null);
    const result = await saveBackupsAction(bodyOf(draft)).catch(() => LOST);
    setSaving(false);
    if (result.kind === 'saved') {
      setSaved(result.settings);
      setDraft(draftOf(result.settings));
      setSaid({ ok: true, text: SETTINGS.saved });
      return;
    }
    if (result.reason === 'unreachable') {
      leaveStale();
    }
    setSaid({ ok: false, text: reasonText(result.reason, result.requestId) });
  };
  return {
    saved,
    draft,
    isSaving,
    said,
    isChanged: !isSame(draft, draftOf(saved)),
    isFewer: saved.keep !== null && draft.often !== 'off' && draft.keep < saved.keep,
    change: (part: Partial<Draft>) => {
      setSaid(null);
      setDraft((now) => ({ ...now, ...part }));
    },
    save: () => void save(),
  };
}
