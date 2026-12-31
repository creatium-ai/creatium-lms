'use client';

import { styled } from '@mui/material/styles';
import { CourseParams } from '@open-lms/contracts';
import { useEffect, useState } from 'react';
import { EarnedAward } from '../../_certificates/earned-award';
import { forLms } from '../../_lms/page-param';
import { pageLms } from '../../_lms/page-lms';
import { CertificateButton, type CertificateView } from './Certificate';

/** Stands apart from the line above it, which says when the course was completed. */
const Below = styled('div')({ marginTop: 12 });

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

/** Mount only on completion. An unavailable certificate never interrupts a finished lesson. */
export function EarnedCertificate({ courseId }: { courseId: string }) {
  const [issued, setIssued] = useState<{ courseId: string; view: CertificateView } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    void lookup(courseId, controller.signal)
      .catch(() => null)
      .then((view) => {
        if (!controller.signal.aborted) {
          setIssued(view ? { courseId, view } : null);
        }
      });
    return () => controller.abort();
  }, [courseId]);
  return issued?.courseId === courseId ? (
    <Below data-certificate>
      <CertificateButton {...issued.view} />
    </Below>
  ) : null;
}
