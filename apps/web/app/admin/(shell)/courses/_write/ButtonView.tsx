'use client';

import type { ReactNodeViewProps } from '@tiptap/react';
import { MAX_BUTTON_LENGTH } from '@open-lms/contracts';
import { useState, type JSX, type KeyboardEvent } from 'react';
import { GoTo } from '../../../../_page/page-styles';
import { linkOf } from './addresses';
import { Frame } from './NodeFrame';
import { WRITE_COPY as C } from './write-copy';
import * as S from './write-styles';

function finish(event: KeyboardEvent<HTMLInputElement>) {
  if (event.nativeEvent.isComposing) {
    return;
  }
  if (event.key === 'Escape') {
    event.currentTarget.value = event.currentTarget.defaultValue;
  }
  if (event.key === 'Escape' || event.key === 'Enter') {
    event.preventDefault();
    event.currentTarget.blur();
  }
}

/** Let the author finish editing before sending a value to autosave. */
function Fields(view: ReactNodeViewProps): JSX.Element {
  const { label, url } = view.node.attrs as { label: string; url: string };
  const [isBad, setBad] = useState(false);
  const commit = (input: HTMLInputElement, key: 'label' | 'url') => {
    const previous = key === 'label' ? label : url;
    const value = key === 'label' ? input.value.trim() : linkOf(input.value);
    input.value = value || previous;
    setBad(false);
    if (value && value !== previous) {
      view.updateAttributes({ [key]: value });
    }
  };
  return (
    <>
      <S.Field
        aria-label={C.buttonLabel}
        placeholder={C.buttonLabel}
        maxLength={MAX_BUTTON_LENGTH}
        defaultValue={label}
        onKeyDown={finish}
        onBlur={({ currentTarget }) => commit(currentTarget, 'label')}
      />
      <S.Field
        aria-label={C.linkAddress}
        aria-invalid={isBad || undefined}
        placeholder="https://"
        inputMode="url"
        defaultValue={url}
        onChange={({ target }) => setBad(linkOf(target.value) === null)}
        onKeyDown={finish}
        onBlur={({ currentTarget }) => commit(currentTarget, 'url')}
      />
    </>
  );
}

export function ButtonView(view: ReactNodeViewProps): JSX.Element {
  const { label } = view.node.attrs as { label: string };
  return (
    <Frame view={view} field={<Fields {...view} />}>
      <GoTo as="span">{label}</GoTo>
    </Frame>
  );
}
