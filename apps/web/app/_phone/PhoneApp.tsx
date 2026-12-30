'use client';

import { styled } from '@mui/material/styles';
import { Dialog, PhoneIcon } from '@open-lms/maker-ui';
import type { StaticImageData } from 'next/image';
import { useState, type JSX, type ReactNode } from 'react';
import picture from '../admin/(shell)/courses/_cover/photos/phone-notes.webp';
import { PHONE_COPY as COPY } from './copy';

const PHOTO = (picture as StaticImageData).src;
const PHOTO_WIDTH = 270;
const CODE = 200;

/** The code beside a photo. A small window has room for the code alone. */
const Panel = styled(Dialog)(({ theme }) => ({
  '& [data-overlay="title"]': { textAlign: 'center', paddingInlineStart: 44 },
  '& [data-overlay="body"]': { display: 'grid', justifyItems: 'center', gap: 16 },
  '& svg[role="img"]': { width: CODE, height: CODE },
  '& p': {
    ...theme.typography.body,
    maxWidth: 280,
    margin: 0,
    textAlign: 'center',
    color: theme.maker.text.secondary,
  },
  [theme.breakpoints.up('md')]: {
    position: 'relative',
    overflow: 'hidden',
    paddingInlineStart: PHOTO_WIDTH + 24,
    '&::before': {
      content: '""',
      position: 'absolute',
      insetBlock: 0,
      insetInlineStart: 0,
      width: PHOTO_WIDTH,
      background: `url("${PHOTO}") 43% center / auto 100%`,
    },
  },
}));

/** The way from this computer to the same LMS on a phone. The page dresses the button. */
export function PhoneApp(props: { className?: string; children: ReactNode }): JSX.Element {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className={props.className}
        aria-haspopup="dialog"
        aria-label={COPY.button}
        onClick={() => setOpen(true)}
      >
        <PhoneIcon size={20} />
        <span>{COPY.button}</span>
      </button>
      <Panel open={open} onClose={() => setOpen(false)} title={COPY.title} size="lg">
        {props.children}
        <p>{COPY.how}</p>
      </Panel>
    </>
  );
}
