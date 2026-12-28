'use client';

import { Button, ConfirmDialog } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import { CLOSE_QUESTION } from './package-copy';
import type { AtRisk } from './use-frame';
import { useWords } from './words';

interface ClosePackageProps {
  closing: boolean;
  /** Why closing now may lose work; null while all of it is saved. */
  atRisk: AtRisk | null;
  onClose: () => void;
}

/** Closes the content: at once when all is saved, else only after a question. */
export function ClosePackage({ closing, atRisk, onClose }: ClosePackageProps): JSX.Element {
  const say = useWords();
  const [asking, setAsking] = useState(false);
  // Work that is saved while the question stands leaves nothing to ask.
  if (asking && atRisk === null) {
    setAsking(false);
  }
  const closeNow = (): void => {
    setAsking(false);
    onClose();
  };
  return (
    <>
      <Button
        variant="secondary"
        size="lg"
        loading={closing}
        busyLabel="Closing"
        onClick={() => (atRisk === null ? onClose() : setAsking(true))}
      >
        {say('Close the course')}
      </Button>
      <ConfirmDialog
        open={asking}
        tone="danger"
        title={say(CLOSE_QUESTION.title)}
        message={say(CLOSE_QUESTION[atRisk ?? 'waiting'])}
        confirmLabel={CLOSE_QUESTION.close}
        cancelLabel={CLOSE_QUESTION.keep}
        onConfirm={closeNow}
        onClose={() => setAsking(false)}
      />
    </>
  );
}
