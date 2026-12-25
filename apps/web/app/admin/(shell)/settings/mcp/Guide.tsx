'use client';

import type { Theme } from '@mui/material/styles';
import useMediaQuery from '@mui/material/useMediaQuery';
import { Button, ChevronLeftIcon, Dialog, Notice, ShieldIcon, UsersIcon } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import { VIEWS, type GuideView } from './guide.data';
import * as S from './Guide.styles';
import { HowItWorks } from './HowItWorks';
import { WhoConnects } from './WhoConnects';

const SIDES = {
  how: { body: <HowItWorks />, icon: <UsersIcon size={16} /> },
  who: { body: <WhoConnects />, icon: <ChevronLeftIcon size={16} /> },
} satisfies Record<GuideView, unknown>;

interface GuideDialogProps {
  onClose: () => void;
}

/** How connecting works, or who does it where: one at a time, so that neither has to scroll. */
function GuideDialog({ onClose }: GuideDialogProps): JSX.Element {
  const [view, setView] = useState<GuideView>('how');
  const isPhone = useMediaQuery<Theme>((theme) => theme.breakpoints.down('sm'), { noSsr: true });
  const { title, summary, note, other, toOther } = VIEWS[view];
  const { body, icon } = SIDES[view];
  const turn = (
    <Button variant="secondary" fullWidth={isPhone} startIcon={icon} onClick={() => setView(other)}>
      {toOther}
    </Button>
  );
  return (
    <Dialog
      open
      onClose={onClose}
      title={title}
      description={summary}
      headerActions={isPhone ? undefined : <S.Turn>{turn}</S.Turn>}
      size="lg"
      phone="sheet"
    >
      <S.Body>
        {isPhone ? turn : null}
        {body}
        <Notice tone="info" icon={<ShieldIcon />}>
          {note}
        </Notice>
      </S.Body>
    </Dialog>
  );
}

/** What an admin sets up, what a person then goes through, and where each role starts. */
export function Guide(): JSX.Element {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        Guide
      </Button>
      {open ? <GuideDialog onClose={() => setOpen(false)} /> : null}
    </>
  );
}
