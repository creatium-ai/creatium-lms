'use client';

import { styled } from '@mui/material/styles';
import { CourseParams } from '@open-lms/contracts';
import { Button } from '@open-lms/maker-ui';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { EarnedAward } from '../../_certificates/earned-award';
import { LocalDate } from '../_courses/LocalDate';
import { forLms } from '../../_lms/page-param';
import { pageLms } from '../../_lms/page-lms';
import { useSeenAgain } from '../_themes/_shared/use-seen-again';
import { CertificateButton, type CertificateView } from './Certificate';
import { isRenewable } from './renewal';
import { RenewCertificate } from './RenewCertificate';

/** Stands apart from the line above it, which says when the course was completed. */
const Below = styled('div')(({ theme }) => ({
  ...theme.typography.bodySm,
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: `${theme.maker.space.xs}px ${theme.maker.space.sm}px`,
  marginTop: 12,
  color: theme.maker.text.secondary,
  '& > b': { flexBasis: '100%', fontWeight: 500, color: theme.maker.text.primary },
}));

interface EarnedView extends CertificateView {
  /** Files wait that were not handed in, and a renewal removes them. */
  removesFiles: boolean;
}
type Award = EarnedView | 'unconfirmed' | null;

async function lookup(courseId: string, signal: AbortSignal): Promise<Award> {
  const course = CourseParams.safeParse({ courseId });
  if (!course.success) {
    return null;
  }
  const path = `/learner-api/me/courses/${course.data.courseId}/certificate`;
  const reply = await fetch(forLms(path, pageLms()), {
    signal,
    cache: 'no-store',
    credentials: 'same-origin',
    redirect: 'error',
  });
  if (!reply.ok) {
    return [401, 403, 404].includes(reply.status) ? null : 'unconfirmed';
  }
  const row = EarnedAward.nullable().safeParse(await reply.json());
  if (!row.success) {
    return 'unconfirmed';
  }
  if (row.data === null || row.data.status === 'withdrawn') {
    return null;
  }
  const { certificateId, brand, filesNotHandedIn: removesFiles = false, ...award } = row.data;
  // The logo of the company on this page, also while another tab has a different one open.
  const picture = brand?.picture && forLms(brand.picture, pageLms());
  return { certificateId, award, brand: { ...brand, picture }, removesFiles };
}

interface EarnedCertificateProps {
  courseId: string;
  /** The person takes the course again for a new one. This one stays theirs. */
  renewing?: boolean;
  /** The lessons can be opened, so the course can be taken again. */
  opens?: boolean;
}

function Expiry({ award }: Pick<CertificateView, 'award'>) {
  return award.expiresOn === null ? null : (
    <span>
      {award.status === 'valid' ? 'Expires on' : 'Expired on'} <LocalDate iso={award.expiresOn} />
    </span>
  );
}

/** What there is to do with it: open it, and near its end take the course again for a new one. */
interface IssuedProps extends EarnedCertificateProps {
  view: EarnedView;
  /** Reads it again, so that what the question says is so now. */
  onAsk: () => Promise<void>;
  onRenewing: (busy: boolean) => void;
}

function Issued({ courseId, opens, view, onAsk, onRenewing }: IssuedProps) {
  const { removesFiles, ...shown } = view;
  const { status, expiresOn } = view.award;
  return (
    <>
      <CertificateButton {...shown} />
      {opens && expiresOn !== null && isRenewable(expiresOn, new Date()) ? (
        <RenewCertificate
          {...{ courseId, expiresOn, removesFiles, onAsk, onRenewing }}
          isValid={status === 'valid'}
        />
      ) : null}
      <Expiry award={view.award} />
    </>
  );
}

function useAward(courseId: string) {
  const [view, setView] = useState<Award>(null);
  const [reading, setReading] = useState(false);
  const current = useRef<AbortController | null>(null);
  const starting = useRef(false);
  const read = useCallback(async () => {
    if (starting.current) {
      return;
    }
    current.current?.abort();
    const request = new AbortController();
    current.current = request;
    setReading(true);
    const next = await lookup(courseId, request.signal).catch(() => 'unconfirmed' as const);
    if (!request.signal.aborted) {
      // Most courses issue nothing. Only show a retry for an award the learner has seen.
      setView((old) => (next === 'unconfirmed' && !old ? null : next));
      setReading(false);
    }
  }, [courseId]);
  useEffect(() => {
    void read();
    return () => current.current?.abort();
  }, [read]);
  useSeenAgain(read);
  const onRenewing = (busy: boolean) => {
    starting.current = busy;
    if (busy) {
      current.current?.abort();
      setReading(false);
    }
  };
  return { view, read, reading, onRenewing };
}

function CurrentAward({ courseId, renewing, opens }: EarnedCertificateProps) {
  const { view, read, reading, onRenewing } = useAward(courseId);
  const row = useRef<HTMLDivElement>(null);
  const focused = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    // The retry and the certificate replace each other, including an open dialog.
    if (
      focused.current &&
      !focused.current.isConnected &&
      document.activeElement === document.body
    ) {
      row.current?.querySelector('button')?.focus();
    }
  }, [view]);
  return view || renewing ? (
    <Below
      ref={row}
      data-certificate
      onFocusCapture={(event) => {
        focused.current = event.target;
      }}
    >
      {renewing ? <b>Renewing your certificate</b> : null}
      {view === 'unconfirmed' ? (
        <>
          <span role="status">Could not check your certificate.</span>
          <Button onClick={() => void read()} loading={reading} busyLabel="Checking">
            Retry certificate
          </Button>
        </>
      ) : null}
      {view && view !== 'unconfirmed' ? (
        <Issued {...{ courseId, view, onRenewing }} onAsk={read} opens={opens && !renewing} />
      ) : null}
    </Below>
  ) : null;
}

/** Finishing a renewal gives another certificate from the same course. */
export function EarnedCertificate(props: EarnedCertificateProps) {
  return <CurrentAward key={`${props.courseId} ${Boolean(props.renewing)}`} {...props} />;
}
