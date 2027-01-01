'use client';

import { styled } from '@mui/material/styles';
import { CourseParams } from '@open-lms/contracts';
import { useEffect, useState } from 'react';
import { EarnedAward } from '../../_certificates/earned-award';
import { LocalDate } from '../_courses/LocalDate';
import { forLms } from '../../_lms/page-param';
import { pageLms } from '../../_lms/page-lms';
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

async function lookup(courseId: string, signal: AbortSignal): Promise<CertificateView | null> {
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
    return null;
  }
  const row = EarnedAward.nullable().safeParse(await reply.json());
  if (!row.success || row.data === null || row.data.status === 'withdrawn') {
    return null;
  }
  const { certificateId, brand, ...award } = row.data;
  // The logo of the company on this page, also while another tab has a different one open.
  const picture = brand?.picture && forLms(brand.picture, pageLms());
  return { certificateId, award, brand: { ...brand, picture } };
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
function Issued({ courseId, opens, view }: EarnedCertificateProps & { view: CertificateView }) {
  const { status, expiresOn } = view.award;
  return (
    <>
      <CertificateButton {...view} />
      {opens && expiresOn !== null && isRenewable(expiresOn, new Date()) ? (
        <RenewCertificate {...{ courseId, expiresOn }} isValid={status === 'valid'} />
      ) : null}
      <Expiry award={view.award} />
    </>
  );
}

/**
 * Mount only on completion, or while it is renewed. An unavailable certificate never interrupts a
 * finished lesson.
 */
export function EarnedCertificate(props: EarnedCertificateProps) {
  const { courseId, renewing = false, opens = false } = props;
  // Finishing a renewal gives another certificate from the same course.
  const key = `${courseId} ${renewing}`;
  const [issued, setIssued] = useState<{ key: string; view: CertificateView } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    void lookup(courseId, controller.signal)
      .catch(() => null)
      .then((view) => {
        if (!controller.signal.aborted) {
          setIssued(view ? { key, view } : null);
        }
      });
    return () => controller.abort();
  }, [courseId, key]);
  const view = issued?.key === key ? issued.view : null;
  return view || renewing ? (
    <Below data-certificate>
      {renewing ? <b>Renewing your certificate</b> : null}
      {view ? <Issued {...{ courseId, view }} opens={opens && !renewing} /> : null}
    </Below>
  ) : null;
}
