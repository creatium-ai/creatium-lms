'use client';

import { Button, Dialog } from '@open-lms/maker-ui';
import { useState } from 'react';
import { AwardPaper } from '../../../../(learner)/_certificates/Certificate';
import type { CertificateBrand } from '../../../../_certificates/CertificateFace';

export interface PreviewDetails {
  course: string;
  company: string;
  brand?: CertificateBrand;
}

/** A fixed sample date makes the selected period easy to verify. No award or link is created. */
export function AwardPreview({ details, term }: { details: PreviewDetails; term: number | null }) {
  const [open, setOpen] = useState(false);
  const completedOn = '2026-03-12';
  const date = new Date(completedOn);
  date.setUTCMonth(date.getUTCMonth() + (term ?? 0));
  const expiresOn = term === null ? null : date.toISOString().slice(0, 10);
  return (
    <>
      <Button type="button" variant="secondary" onClick={() => setOpen(true)}>
        Preview
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Certificate preview"
        description="Sample learner and dates"
        size="lg"
      >
        <AwardPaper
          brand={details.brand}
          award={{
            company: details.company,
            course: details.course,
            recipient: 'Amelia Rose',
            completedOn,
            expiresOn,
            status: 'valid',
          }}
        />
      </Dialog>
    </>
  );
}
