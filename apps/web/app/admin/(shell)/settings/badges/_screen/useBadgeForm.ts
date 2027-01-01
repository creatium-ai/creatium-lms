import type { Badge } from '@open-lms/contracts';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { badgePictureAddress } from '../../../../../_badges/picture-address';
import { newId } from '../../../../../_ui/new-id';
import { useChanges } from '../../sign-in/_screen/useChanges';
import { deleteBadgeAction, saveBadgeAction, type DoneResult, type SaveResult } from '../_actions';
import { BADGES_PATH, badgePath, SAID } from '../_copy';
import { badgeReason, refusalText } from '../_reasons';
import {
  draftOf,
  errorsOf,
  givenOf,
  hasNewGoal,
  type BadgeDraft,
  type DraftErrors,
} from '../_state/draft';

function useDraft(badge: Badge | null) {
  const [draft, setDraft] = useState(() => draftOf(badge));
  const [errors, setErrors] = useState<DraftErrors>({});
  const set = (change: Partial<BadgeDraft>): void => {
    setErrors({});
    setDraft((before) => ({ ...before, ...change }));
  };
  const check = (): boolean => {
    const wrong = errorsOf(draft);
    setErrors(wrong);
    return Object.keys(wrong).length === 0;
  };
  /** What was sent of the picture is saved now. One chosen since then still has to be. */
  const keepPicture = (sent: BadgeDraft, { picture }: Badge): void =>
    setDraft((now) =>
      now.newPicture === sent.newPicture
        ? { ...now, picture: badgePictureAddress(picture), newPicture: undefined }
        : now,
    );
  return { draft, errors, set, check, keepPicture };
}

/** Sends the form, and keeps what the next save starts from. */
function useSending(
  badge: Badge | null,
  { draft, keepPicture }: Pick<ReturnType<typeof useDraft>, 'draft' | 'keepPicture'>,
) {
  const router = useRouter();
  const changes = useChanges();
  // What the form was filled from. Not the newest: a save over a change unseen has to be refused.
  const [base, setBase] = useState(badge);
  // The same for each try, so that a lost answer never makes two.
  const [key] = useState(newId);
  const send = async (): Promise<void> => {
    const given = givenOf(draft);
    const body = base
      ? { ...given, active: draft.active, revision: base.revision }
      : { ...given, key };
    const answer = await changes.run(() => saveBadgeAction(base?.id ?? null, body));
    const result = answer as SaveResult | null;
    if (result?.kind === 'saved') {
      changes.say({ tone: 'done', text: SAID });
      setBase(result.badge);
      keepPicture(draft, result.badge);
      if (base === null) {
        router.replace(badgePath(result.badge.id));
      }
    } else if (result) {
      changes.say({ tone: 'problem', text: refusalText(result) });
    }
  };
  return { base, changes, send };
}

type Sending = Pick<ReturnType<typeof useSending>, 'base' | 'changes'>;

/** Deletes a badge nobody has. Null for a new one and for one that somebody has. */
function useDeleting({ base, changes }: Sending, people: number) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  if (base === null || people > 0) {
    return null;
  }
  const { id, revision } = base;
  const confirm = async (): Promise<void> => {
    setAsking(false);
    const answer = await changes.run(() => deleteBadgeAction(id, revision));
    const result = answer as DoneResult | null;
    if (result?.kind === 'done') {
      router.replace(BADGES_PATH);
    } else if (result) {
      changes.say({ tone: 'problem', text: badgeReason(result.reason, result.requestId) });
    }
  };
  return {
    asking,
    ask: () => setAsking(true),
    close: () => setAsking(false),
    confirm: () => void confirm(),
  };
}

/** The form of one badge: `badge` is null for a new one. */
export function useBadgeForm(badge: Badge | null) {
  const { check, keepPicture, ...form } = useDraft(badge);
  const { base, changes, send } = useSending(badge, { draft: form.draft, keepPicture });
  const deleting = useDeleting({ base, changes }, badge?.people ?? 0);
  const save = (): void => {
    if (check()) {
      void send();
    }
  };
  const countsFromNow = hasNewGoal(base, form.draft);
  return { ...form, isNew: base === null, countsFromNow, deleting, changes, save };
}

export type BadgeFormState = ReturnType<typeof useBadgeForm>;
