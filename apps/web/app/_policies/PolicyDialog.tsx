'use client';

import type { PolicyWords } from '@open-lms/contracts';
import { Button, Dialog, Notice, Spinner } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import { readPolicyAction } from './accept-action';
import { MINE } from './copy';
import { PolicyContent } from './PolicyContent';

interface Reading {
  title: string;
  /** `null` while it is read. */
  words: PolicyWords | 'failed' | null;
}

export interface PolicyReader {
  open: boolean;
  shown: Reading | null;
  read: (policy: { id: string; title: string }) => void;
  close: () => void;
}

/** Reads the words of a policy once somebody asks for them. */
export function usePolicyReader(): PolicyReader {
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState<(Reading & { id: string }) | null>(null);
  const read = async (id: string, title: string): Promise<void> => {
    setOpen(true);
    setShown({ id, title, words: null });
    const words = (await readPolicyAction(id).catch(() => null)) ?? 'failed';
    // An answer about another one that was opened meanwhile is not shown.
    setShown((now) => (now?.id === id ? { id, title, words } : now));
  };
  return {
    open,
    shown,
    read: ({ id, title }) => void read(id, title),
    close: () => setOpen(false),
  };
}

function Words({ words }: Pick<Reading, 'words'>): JSX.Element {
  if (words === null) {
    return <Spinner label={MINE.loading} />;
  }
  return words === 'failed' ? (
    <Notice tone="warning" role="alert">
      {MINE.failed}
    </Notice>
  ) : (
    <PolicyContent content={words} />
  );
}

/** The words of one policy. */
export function PolicyDialog({ reader }: { reader: PolicyReader }): JSX.Element {
  const { open, shown, close } = reader;
  return (
    <Dialog
      open={open}
      size="lg"
      title={shown?.title ?? MINE.title}
      onClose={close}
      actions={
        <Button variant="secondary" onClick={close}>
          {MINE.close}
        </Button>
      }
    >
      <Words words={shown?.words ?? null} />
    </Dialog>
  );
}
