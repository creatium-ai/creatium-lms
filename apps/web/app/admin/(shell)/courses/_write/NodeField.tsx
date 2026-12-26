'use client';

import type { ReactNodeViewProps } from '@tiptap/react';
import { MAX_BUTTON_LENGTH, MAX_EMBED_TITLE_LENGTH } from '@open-lms/contracts';
import { useId, useState, type JSX, type KeyboardEvent } from 'react';
import { linkOf } from './addresses';
import { WRITE_COPY as C } from './write-copy';
import * as S from './write-styles';

interface FieldProps {
  view: ReactNodeViewProps;
  name: 'label' | 'url' | 'title';
}

interface Draft {
  original: string;
  typed: string;
  sent: string;
}

/** Save usable edits as they happen. Keep the spelling and spaces while typing. */
function useField({ view, name }: FieldProps) {
  const value = view.node.attrs[name] as string;
  const [draft, setDraft] = useState<Draft | null>(null);
  const [notice, setNotice] = useState(false);
  const address = name === 'url';
  // An undo or redo replaced the node. Do not put the old draft back on blur.
  const active = draft?.sent === value ? draft : null;

  function change(typed: string) {
    const original = active?.original ?? value;
    const next = address ? linkOf(typed) : typed.trim();
    // Erasing the field letter by letter must not leave a fragment in the saved page.
    const sent = next || original;
    setNotice(!next);
    setDraft({ typed, original, sent });
    if (sent !== value) {
      view.updateAttributes({ [name]: sent });
    }
  }

  function finish(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing || !['Escape', 'Enter'].includes(event.key)) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    if (event.key === 'Escape') {
      setNotice(false);
      if (active && active.original !== value) {
        view.updateAttributes({ [name]: active.original });
      }
    }
    setDraft(null);
  }

  return {
    active,
    value,
    notice: name === 'title' ? notice && !!active : notice,
    change,
    finish,
    blur: () => setDraft(null),
  };
}

const INPUTS = {
  title: { 'aria-label': C.embedName, placeholder: C.embedName, maxLength: MAX_EMBED_TITLE_LENGTH },
  label: { 'aria-label': C.buttonLabel, placeholder: C.buttonLabel, maxLength: MAX_BUTTON_LENGTH },
  url: { 'aria-label': C.linkAddress, placeholder: 'https://', inputMode: 'url' },
} as const;

const NOTICE = { label: C.buttonBad, url: C.linkBad, title: C.embedNameBad };

export function NodeField(props: FieldProps): JSX.Element {
  const { active, value, notice, change, finish, blur } = useField(props);
  const id = useId();
  return (
    <>
      <S.Field
        {...INPUTS[props.name]}
        aria-invalid={(notice && !!active) || undefined}
        aria-describedby={notice ? id : undefined}
        value={active?.typed ?? value}
        onChange={({ target }) => change(target.value)}
        onKeyDown={finish}
        onBlur={blur}
      />
      {notice ? (
        <S.Bad id={id} role="alert">
          {NOTICE[props.name]}
        </S.Bad>
      ) : null}
    </>
  );
}
