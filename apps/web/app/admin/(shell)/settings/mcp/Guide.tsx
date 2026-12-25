'use client';

import type { McpGroupSetting } from '@open-lms/contracts';
import type { Theme } from '@mui/material/styles';
import useMediaQuery from '@mui/material/useMediaQuery';
import { Button, ChevronLeftIcon, Dialog, Notice, ShieldIcon, UsersIcon } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import { offText, VIEWS, type GuideView } from './guide.data';
import * as S from './Guide.styles';
import { HowItWorks } from './HowItWorks';
import { WhoConnects } from './WhoConnects';

const ICONS = { how: <UsersIcon size={16} />, who: <ChevronLeftIcon size={16} /> };

export interface GuideProps {
  /** The groups of tools with their switch. Left out by an older API. */
  groups?: readonly McpGroupSetting[];
}

interface GuideDialogProps extends GuideProps {
  onClose: () => void;
}

/** How connecting works, or who does it where: one at a time, so that neither has to scroll. */
function GuideDialog({ groups, onClose }: GuideDialogProps): JSX.Element {
  const [view, setView] = useState<GuideView>('how');
  const isPhone = useMediaQuery<Theme>((theme) => theme.breakpoints.down('sm'), { noSsr: true });
  const { title, summary, note, other, toOther } = VIEWS[view];
  const off = offText(groups);
  const turn = (
    <Button
      variant="secondary"
      fullWidth={isPhone}
      startIcon={ICONS[view]}
      onClick={() => setView(other)}
    >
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
        {view === 'how' ? <HowItWorks off={off} /> : <WhoConnects />}
        <Notice tone="info" icon={<ShieldIcon />}>
          {note}
          {view === 'who' && off ? <div>{off}</div> : null}
        </Notice>
      </S.Body>
    </Dialog>
  );
}

/** What an admin sets up, what a person then goes through, and where each role starts. */
export function Guide({ groups }: GuideProps): JSX.Element {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        Guide
      </Button>
      {open ? <GuideDialog groups={groups} onClose={() => setOpen(false)} /> : null}
    </>
  );
}
