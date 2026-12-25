'use client';

import type { ReactNodeViewProps } from '@tiptap/react';
import { MAX_BUTTON_LENGTH } from '@open-lms/contracts';
import { useState, type JSX } from 'react';
import { GoTo } from '../../../../_page/page-styles';
import { linkOf } from './addresses';
import { Frame } from './NodeFrame';
import { WRITE_COPY as C } from './write-copy';
import * as S from './write-styles';

/** A button on the page. While it is changed it keeps its last name and address that can be used. */
export function ButtonView(view: ReactNodeViewProps): JSX.Element {
  const { label, url } = view.node.attrs as { label: string; url: string };
  const [isBad, setBad] = useState(false);
  const setUrl = (typed: string) => {
    const address = linkOf(typed);
    setBad(address === null);
    if (address !== null) {
      view.updateAttributes({ url: address });
    }
  };
  const field = (
    <>
      <S.Field
        aria-label={C.buttonLabel}
        placeholder={C.buttonLabel}
        maxLength={MAX_BUTTON_LENGTH}
        defaultValue={label}
        onChange={({ target }) =>
          target.value.trim() ? view.updateAttributes({ label: target.value }) : undefined
        }
      />
      <S.Field
        aria-label={C.linkAddress}
        aria-invalid={isBad || undefined}
        placeholder="https://"
        inputMode="url"
        defaultValue={url}
        onChange={({ target }) => setUrl(target.value)}
      />
    </>
  );
  return (
    <Frame view={view} field={field}>
      <GoTo as="span">{label}</GoTo>
    </Frame>
  );
}
