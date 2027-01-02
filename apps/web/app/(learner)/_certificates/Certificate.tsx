'use client';

import { styled, ThemeProvider } from '@mui/material/styles';
import type { CertificateDetails } from '@open-lms/contracts';
import { Button, createMakerTheme, Dialog, Lozenge, parseHex } from '@open-lms/maker-ui';
import { useLayoutEffect, useRef, useState, type JSX } from 'react';
import { createPortal } from 'react-dom';
import { readable } from '../../_brand/color';
import { CertificateFace, type CertificateBrand } from '../../_certificates/CertificateFace';
import styles from './certificate.module.css';
import { DownloadCertificate } from './DownloadCertificate';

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
  /** With it the learner can save the file the server made. */
  certificateId?: string;
  award: CertificateDetails;
  brand?: CertificateBrand;
}

// The dialog and its print copy use the same opaque paper, including in Room.
const paper = createMakerTheme();

export function AwardPaper({ award, brand }: CertificateView) {
  // A light brand color is darkened until the name reads on the white paper.
  const color = parseHex(brand?.primary ?? '');
  const primary = color ? readable(color, paper.maker.surface.actionSecondary) : undefined;
  return (
    <ThemeProvider theme={paper}>
      <CertificateFace award={award} brand={{ ...brand, primary }} />
    </ThemeProvider>
  );
}

function Save({ certificateId }: Pick<CertificateView, 'certificateId'>) {
  return certificateId ? (
    <DownloadCertificate certificateId={certificateId} />
  ) : (
    <Button type="button" onClick={() => window.print()}>
      Print or save as PDF
    </Button>
  );
}

/** The caller must provide only the signed-in learner’s own issued award. */
export function Certificate(props: CertificateView): JSX.Element {
  const { status } = props.award;
  const valid = status === 'valid';
  const actions = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    // Expiry can remove a focused Print or Download button while the dialog stays open.
    if (!valid && document.activeElement === document.body) {
      actions.current?.closest<HTMLElement>('[role="dialog"]')?.focus();
    }
  }, [valid]);
  return (
    <Page>
      <AwardPaper {...props} />
      <div ref={actions} className={styles.actions}>
        <Footer>
          <div data-expired={!valid || undefined}>
            <Lozenge tone={valid ? 'success' : 'error'} dot>
              {labels[status]}
            </Lozenge>
          </div>
          {valid ? <Save certificateId={props.certificateId} /> : null}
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
              <AwardPaper {...props} />
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
