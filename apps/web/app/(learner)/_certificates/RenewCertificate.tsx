'use client';

import { Button, ConfirmDialog, Notice } from '@open-lms/maker-ui';
import { useRef, useState, type JSX } from 'react';
import { leaveFor } from '../../_lms/leave';
import { useHasLeft } from '../../_ui/useHasLeft';
import { renewCertificate } from '../_client/renew-certificate';
import { LocalDate } from '../_courses/LocalDate';
import { coursePath } from '../_ui/routes';
import { whyNot } from './renewal';

interface RenewCertificateProps {
  courseId: string;
  expiresOn: string;
  isValid: boolean;
  onRenewing: (busy: boolean) => void;
}

function useRenewal(courseId: string, onRenewing: RenewCertificateProps['onRenewing']) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const sent = useRef(false);
  const hasLeft = useHasLeft();
  const renew = async (): Promise<void> => {
    // A second press can come before the button shows that it is busy.
    if (sent.current) {
      return;
    }
    sent.current = true;
    onRenewing(true);
    setBusy(true);
    setProblem(null);
    const { pathname } = window.location;
    const answer = await renewCertificate(courseId);
    const why = answer.ok ? null : whyNot(answer.failure);
    // This part may be gone while the page is still there: a look can draw it anew at another size.
    if (hasLeft.current && (why !== null || window.location.pathname !== pathname)) {
      return;
    }
    if (why === null) {
      // The page is read whole: a player on it still has the attempt that was set aside.
      leaveFor(coursePath(courseId));
      return;
    }
    sent.current = false;
    onRenewing(false);
    setBusy(false);
    setProblem(why);
  };
  return { busy, problem, renew, forget: () => setProblem(null) };
}

/** Takes the course again for a new certificate, after one question. */
export function RenewCertificate(props: RenewCertificateProps): JSX.Element {
  const { courseId, expiresOn, isValid } = props;
  const [asking, setAsking] = useState(false);
  const { busy, problem, renew, forget } = useRenewal(courseId, props.onRenewing);
  const open = (): void => {
    forget();
    setAsking(true);
  };
  const message = isValid ? (
    <>
      The lessons start again. Your current certificate stays valid until{' '}
      <LocalDate iso={expiresOn} />, and your earlier results are kept.
    </>
  ) : (
    'The lessons start again. Your earlier results are kept.'
  );
  return (
    <>
      <Button onClick={open}>Renew</Button>
      <ConfirmDialog
        open={asking}
        phone="sheet"
        title="Renew your certificate?"
        message={message}
        confirmLabel="Renew"
        loading={busy}
        onConfirm={() => void renew()}
        onClose={() => setAsking(false)}
      >
        {problem === null ? null : (
          <Notice tone="warning" role="alert">
            {problem}
          </Notice>
        )}
      </ConfirmDialog>
    </>
  );
}
