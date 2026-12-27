'use client';

import { styled } from '@mui/material/styles';
import type { CertificateDetails } from '@open-lms/contracts';
import { Button, Dialog, Lozenge } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import { createPortal } from 'react-dom';
import { CertificateFace, type CertificateBrand } from '../../_certificates/CertificateFace';
import styles from './certificate.module.css';

const Page = styled('div')(({ theme }) => ({
  minWidth: 0,
  maxWidth: theme.maker.additive.overlay.dialogWidth.lg,
  width: '100%',
  marginInline: 'auto',
}));

const Footer = styled('div')(({ theme }) => ({
  display: 'grid',
  justifyItems: 'center',
  gap: theme.maker.space.md,
  paddingTop: theme.maker.space.md,
  '& [data-expired] > span': { color: theme.maker.status.error.fg },
}));

const labels = { valid: 'Valid', expired: 'Expired', withdrawn: 'Withdrawn' };

export interface CertificateView {
  award: CertificateDetails;
  brand?: CertificateBrand;
}

/** Only the signed-in learner's own issued award is passed down by the course loader. */
export function Certificate(props: CertificateView): JSX.Element {
  const { status } = props.award;
  const valid = status === 'valid';
  return (
    <Page>
      <CertificateFace {...props} />
      <div className={styles.actions}>
        <Footer>
          <div data-expired={!valid || undefined}>
            <Lozenge tone={valid ? 'success' : 'error'} dot>
              {labels[status]}
            </Lozenge>
          </div>
          {valid ? (
            <Button type="button" onClick={() => window.print()}>
              Print or save as PDF
            </Button>
          ) : null}
        </Footer>
      </div>
    </Page>
  );
}

/** A finished course can open its award without losing the current place in the player. */
export function CertificateButton(props: CertificateView) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" variant="secondary" onClick={() => setOpen(true)}>
        Certificate
      </Button>
      <Dialog title="Certificate" size="lg" open={open} onClose={() => setOpen(false)}>
        <Certificate {...props} />
      </Dialog>
      {open && props.award.status === 'valid'
        ? createPortal(
            <div className={styles.printOnly} aria-hidden="true">
              <CertificateFace {...props} />
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
