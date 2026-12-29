'use client';

import { ConfirmDialog } from '@open-lms/maker-ui';
import { useRouter } from 'next/navigation';
import { useState, type JSX } from 'react';
import { useCloseWarning, useHeldBack, useHeldLinks } from '../../courses/_upload/browser';

export interface LeaveQuestionProps {
  words: { title: string; message: string; confirmLabel: string; cancelLabel: string };
  /** Where to when it is not known where the person was going. */
  home: string;
}

/** Asks before the page is left, until the result is here. */
export function LeaveQuestion({ words, home }: LeaveQuestionProps): JSX.Element {
  const router = useRouter();
  const [leaving, setLeaving] = useState<string | null>(null);
  useCloseWarning(true);
  useHeldLinks(true, setLeaving);
  useHeldBack(true, setLeaving);
  return (
    <ConfirmDialog
      open={leaving !== null}
      {...words}
      onClose={() => setLeaving(null)}
      onConfirm={() => router.push(leaving ?? home)}
    />
  );
}
