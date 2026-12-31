'use client';

import { styled } from '@mui/material/styles';
import { Button } from '@open-lms/maker-ui';
import { forLms } from '../../_lms/page-param';
import { pageLms } from '../../_lms/page-lms';
import { useDataDownload } from '../../_ui/useDownload';

const PDF = { name: () => 'certificate.pdf', type: 'application/pdf' };

const Ways = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  justifyContent: 'center',
  gap: theme.maker.space.sm,
}));

export function DownloadCertificate({ certificateId }: { certificateId: string }) {
  const { run, busy, message } = useDataDownload(
    forLms(`/learner-api/me/certificates/${certificateId}/download`, pageLms()),
    PDF,
  );
  return (
    <>
      <Ways>
        <Button type="button" onClick={run} disabled={busy}>
          Download PDF
        </Button>
        <Button type="button" variant="secondary" onClick={() => window.print()}>
          Print
        </Button>
      </Ways>
      <span role="status">{message}</span>
    </>
  );
}
