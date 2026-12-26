'use client';

import { styled } from '@mui/material/styles';
import { INVITE_LIMITS } from '@open-lms/contracts';
import { TextField } from '@open-lms/maker-ui';
import { useState, type JSX, type Ref } from 'react';
import { HIDE, PASSWORD_HINT, SHOW } from '../invite/_ui/copy';

/** 36px high in the field; a finger gets more, above and under it. */
const ShowButton = styled('button')(({ theme: { maker } }) => ({
  position: 'relative',
  flex: 'none',
  height: 36,
  marginInlineEnd: 7 - 17,
  padding: '0 12px',
  border: 0,
  borderRadius: 8,
  background: 'none',
  color: maker.surface.action,
  font: 'inherit',
  fontSize: 14,
  fontWeight: 500,
  cursor: 'pointer',
  '&::after': { content: '""', position: 'absolute', inset: '-4px 0' },
  '&:focus-visible': { outline: `2px solid ${maker.border.focused}`, outlineOffset: -2 },
}));

export interface NewPasswordProps {
  ref?: Ref<HTMLInputElement>;
  label?: string;
  /** Left out: the shortest length. Empty: nothing. */
  hint?: string;
  value: string;
  error?: string;
  /** A screen reader says the error as soon as it is there. */
  alerts?: boolean;
  readOnly?: boolean;
  onChange: (typed: string) => void;
}

/** One field with "Show", and no second one to type it again. */
export function NewPassword(props: NewPasswordProps): JSX.Element {
  const { ref, value, error, alerts, readOnly, onChange } = props;
  const { label = 'New password', hint = PASSWORD_HINT } = props;
  const [shown, setShown] = useState(false);
  const word = shown ? HIDE : SHOW;
  return (
    <TextField
      ref={ref}
      size="lg"
      label={label}
      placeholder="Create a password"
      type={shown ? 'text' : 'password'}
      autoComplete="new-password"
      autoCapitalize="none"
      autoCorrect="off"
      spellCheck={false}
      maxLength={INVITE_LIMITS.passwordMax}
      // Said once: a short password's error is the hint word for word.
      hint={hint === '' || error === hint ? undefined : hint}
      value={value}
      readOnly={readOnly}
      error={error && alerts ? <span role="alert">{error}</span> : error}
      suffix={
        <ShowButton type="button" aria-label={`${word} password`} onClick={() => setShown(!shown)}>
          {word}
        </ShowButton>
      }
      onChange={(event) => onChange(event.target.value)}
    />
  );
}
