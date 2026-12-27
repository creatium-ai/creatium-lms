'use client';

import { styled } from '@mui/material/styles';
import { ChevronDownIcon } from '@open-lms/maker-ui';
import { useId, useState, type JSX, type ReactNode } from 'react';
import { MIN_TOUCH_TARGET } from '../../../_ui/touch';

const Toggle = styled('button')(({ theme }) => ({
  ...theme.typography.label,
  display: 'flex',
  alignItems: 'center',
  gap: theme.maker.space.sm,
  width: '100%',
  minHeight: MIN_TOUCH_TARGET,
  padding: 0,
  border: 0,
  borderRadius: theme.maker.corner.controlSm,
  background: 'none',
  color: theme.maker.scale.teal['700'],
  textAlign: 'start',
  cursor: 'pointer',
  '&:focus-visible': { outline: `2px solid ${theme.maker.border.focused}`, outlineOffset: 2 },
  '& > svg': { flex: 'none', transition: 'transform 150ms' },
  '&[aria-expanded="true"] > svg': { transform: 'rotate(180deg)' },
  '@media (prefers-reduced-motion: reduce)': { '& > svg': { transition: 'none' } },
}));

const Line = styled('span')(({ theme }) => ({
  ...theme.typography.bodySm,
  flex: '1 1 0',
  minWidth: 0,
  color: theme.maker.text.secondary,
  textAlign: 'end',
  overflowWrap: 'anywhere',
}));

const Panel = styled('div')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.xs,
  paddingBlock: theme.maker.space.xs,
  minWidth: 0,
  '&[hidden]': { display: 'none' },
}));

interface FoldProps {
  title: string;
  /** What is inside in a few words, at the end of the line. */
  line?: string;
  /** Open from the start, where what is inside is short. */
  startsOpen?: boolean;
  /** Lists that fetch their own data can wait until the panel opens. */
  mountOnOpen?: boolean;
  children: ReactNode;
}

/** What is seldom needed, behind an arrow: its name, and all of it once that is pressed. */
export function Fold({
  title,
  line = '',
  startsOpen = false,
  mountOnOpen,
  children,
}: FoldProps): JSX.Element {
  const [open, setOpen] = useState(startsOpen);
  const panel = useId();
  return (
    <div>
      <Toggle
        type="button"
        aria-expanded={open}
        aria-controls={panel}
        onClick={() => setOpen((now) => !now)}
      >
        {title}
        <Line>{line}</Line>
        <ChevronDownIcon size={20} />
      </Toggle>
      <Panel id={panel} hidden={!open}>
        {open || !mountOnOpen ? children : null}
      </Panel>
    </div>
  );
}
