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
  /** Files wait that were not handed in, and go as the lessons start again. */
  removesFiles: boolean;
  /** Looks again before the question: a file can have been added since the page opened. */
  onAsk: () => Promise<void>;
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

type MeaningProps = Pick<RenewCertificateProps, 'expiresOn' | 'isValid' | 'removesFiles'>;

/** What a renewal does to what is there now. */
const Meaning = ({ expiresOn, isValid, removesFiles }: MeaningProps): JSX.Element => (
  <>
    {isValid ? (
      <>
        The lessons start again. Your current certificate stays valid until{' '}
        <LocalDate iso={expiresOn} />, and your earlier results are kept.
      </>
    ) : (
      'The lessons start again. Your earlier results are kept.'
    )}
    {removesFiles ? (
      <>
        <br />
        Files you added but did not hand in will be removed.
      </>
    ) : null}
  </>
);

/** Takes the course again for a new certificate, after one question. */
export function RenewCertificate(props: RenewCertificateProps): JSX.Element {
  const { courseId, expiresOn, isValid, removesFiles, onAsk } = props;
  const [asking, setAsking] = useState(false);
  const [looking, setLooking] = useState(false);
  const { busy, problem, renew, forget } = useRenewal(courseId, props.onRenewing);
  const open = async (): Promise<void> => {
    forget();
    setLooking(true);
    await onAsk();
    setLooking(false);
    setAsking(true);
  };
  return (
    <>
      <Button onClick={() => void open()} loading={looking} busyLabel="Checking">
        Renew
      </Button>
      <ConfirmDialog
        open={asking}
        phone="sheet"
        title="Renew your certificate?"
        message={<Meaning {...{ expiresOn, isValid, removesFiles }} />}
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
