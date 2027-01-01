'use client';

import { styled } from '@mui/material/styles';
import { shownJoinCode } from '@open-lms/contracts';
import { Checkbox, ConfirmDialog, TextField } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import { TouchButton, TouchCopyButton } from '../../../_ui/TouchButton';
import { DUE_COPY } from '../_due/due-copy';
import { isOver } from './model';
import type { CatalogCard } from './use-catalog';

const Fields = styled('div')(({ theme }) => ({
  display: 'grid',
  justifyItems: 'start',
  gap: theme.maker.space.sm,
  '& p': { ...theme.typography.bodySm, color: theme.maker.text.secondary, margin: 0 },
}));

const Line = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: theme.maker.space.sm,
}));

/** Spaced out, to be read aloud or copied by hand. */
const Code = styled('strong')(({ theme }) => ({
  ...theme.typography.sectionTitle,
  color: theme.maker.text.primary,
  letterSpacing: '0.08em',
  whiteSpace: 'nowrap',
  marginInlineEnd: theme.maker.space.sm,
}));

type Props = Pick<CatalogCard, 'draft' | 'saved' | 'edited' | 'status' | 'edit' | 'makeNew'>;

/** The code to give to people, and another one in its place. */
function CurrentCode({ saved, edited, status, makeNew }: Props): JSX.Element {
  const [asking, setAsking] = useState(false);
  const { code } = saved;
  if (!code) {
    return <p>You get the code when you save.</p>;
  }
  const shown = shownJoinCode(code.text);
  const busy = status === 'saving' || status === 'unknown';
  const confirm = (): void => {
    setAsking(false);
    void makeNew();
  };
  return (
    <>
      <Line>
        <Code>{shown}</Code>
        <TouchCopyButton size="sm" text={shown} label="Copy" />
        <TouchButton
          size="sm"
          variant="tertiary"
          disabled={busy || edited}
          onClick={() => setAsking(true)}
        >
          New code
        </TouchButton>
      </Line>
      {isOver(code.until) ? <p>The last day is over, so this code no longer works.</p> : null}
      <ConfirmDialog
        open={asking}
        tone="danger"
        title="Make a new code?"
        message="The code people have now stops working at once. Everyone who joined stays enrolled."
        confirmLabel="Make a new code"
        onConfirm={confirm}
        onClose={() => setAsking(false)}
      />
    </>
  );
}

/** For a course that people join with a code: the code, who sees the course, and its last day. */
export function CodeFields(props: Props): JSX.Element {
  const { draft, status, edit } = props;
  const disabled = status === 'saving' || status === 'unknown';
  return (
    <Fields>
      <CurrentCode {...props} />
      <Checkbox
        label="Show the course on the Courses page"
        checked={draft.listed}
        disabled={disabled}
        onChange={(listed) => edit({ listed })}
      />
      <Checkbox
        label="Set a last day for the code"
        checked={draft.ends}
        disabled={disabled}
        onChange={(ends) => edit({ ends })}
      />
      {draft.ends ? (
        <TextField
          type="date"
          label="Last day"
          value={draft.lastDay}
          disabled={disabled}
          error={status === 'wrong_day' ? DUE_COPY.dateWrong : undefined}
          onChange={({ target }) => edit({ lastDay: target.value })}
        />
      ) : null}
    </Fields>
  );
}
