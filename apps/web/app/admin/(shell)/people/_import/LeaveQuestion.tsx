'use client';

import { ConfirmDialog } from '@open-lms/maker-ui';
import { useRouter } from 'next/navigation';
import { useState, type JSX } from 'react';
import { useCloseWarning, useHeldBack, useHeldLinks } from '../../courses/_upload/browser';

export interface LeaveQuestionProps {
  words: { title: string; message: string; confirmLabel: string; cancelLabel: string };
  /** Where to when it is not known where the person was going. */
  home: string;
  /** Saves first. Without a question when this says that nothing is lost. */
  save?: () => Promise<boolean>;
}

/** A save that takes longer than this is asked about: nobody is held on a page for it. */
const SAVE_WAIT_MS = 3000;

const inTime = (save: Promise<boolean>): Promise<boolean> =>
  Promise.race([
    save,
    new Promise<boolean>((resolve) => {
      setTimeout(resolve, SAVE_WAIT_MS, false);
    }),
  ]);

/** Asks before the page is left, until the result is here. */
export function LeaveQuestion({ words, home, save }: LeaveQuestionProps): JSX.Element {
  const router = useRouter();
  const [leaving, setLeaving] = useState<string | null>(null);
  const hold = async (href: string): Promise<void> => {
    if (save && (await inTime(save()))) {
      router.push(href);
    } else {
      setLeaving(href);
    }
  };
  useCloseWarning(true);
  useHeldLinks(true, (href) => void hold(href));
  useHeldBack(true, (href) => void hold(href));
  return (
    <ConfirmDialog
      open={leaving !== null}
      {...words}
      onClose={() => setLeaving(null)}
      onConfirm={() => router.push(leaving ?? home)}
    />
  );
}
