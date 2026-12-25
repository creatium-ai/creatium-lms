'use client';

import type { Editor } from '@tiptap/core';
import { Button } from '@open-lms/maker-ui';
import { useId, useState, type FormEvent, type JSX } from 'react';
import { linkOf, videoOf } from './addresses';
import { putBlock } from './put-block';
import type { Panel } from './Toolbar';
import { WRITE_COPY as C } from './write-copy';
import * as S from './write-styles';

/** Links the chosen words, or puts the address itself where nothing is chosen. */
function putLink(editor: Editor, href: string): void {
  const go = editor.chain().focus();
  if (editor.state.selection.empty && !editor.isActive('link')) {
    const text = href.replace(/^https?:\/\//, '').replace(/\/$/, '');
    const words = { type: 'text', text, marks: [{ type: 'link', attrs: { href } }] };
    go.insertContent([words, { type: 'text', text: ' ' }]).run();
  } else {
    go.extendMarkRange('link').setLink({ href }).run();
  }
}

const putVideo = (editor: Editor, url: string): void =>
  putBlock(editor, { type: 'video', attrs: { url } });

const KINDS = {
  link: { label: C.linkAddress, hint: 'https://', bad: C.linkBad, read: linkOf, put: putLink },
  video: {
    label: C.videoAddress,
    hint: C.videoHint,
    bad: C.videoBad,
    read: videoOf,
    put: putVideo,
  },
} as const;

export interface AddressPanelProps {
  editor: Editor;
  panel: Panel;
  onClose: () => void;
}

/** What is typed in the panel, and what its buttons do with it. */
function useAddress({ editor, panel, onClose }: AddressPanelProps) {
  const kind = KINDS[panel];
  const isLinked = panel === 'link' && editor.isActive('link');
  const [typed, setTyped] = useState(isLinked ? String(editor.getAttributes('link').href) : '');
  const [isBad, setBad] = useState(false);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    // The screen can be over a form of its own, which this is not part of.
    event.stopPropagation();
    const address = kind.read(typed);
    setBad(address === null);
    if (address !== null) {
      kind.put(editor, address);
      onClose();
    }
  };
  const unlink = () => {
    editor.chain().focus().extendMarkRange('link').unsetLink().run();
    onClose();
  };
  return { kind, isLinked, typed, setTyped, isBad, submit, unlink };
}

/** Asks for one address, under the toolbar, with the page still in sight. */
export function AddressPanel(props: AddressPanelProps): JSX.Element {
  const { onClose } = props;
  const errorId = useId();
  const { kind, isLinked, typed, setTyped, isBad, submit, unlink } = useAddress(props);
  return (
    <S.Panel
      noValidate
      onSubmit={submit}
      onKeyDown={(e) => (e.key === 'Escape' ? onClose() : null)}
    >
      <S.Field
        // It was asked for by a press on its tool.
        autoFocus
        aria-label={kind.label}
        aria-invalid={isBad || undefined}
        aria-describedby={isBad ? errorId : undefined}
        placeholder={kind.hint}
        inputMode="url"
        autoComplete="off"
        value={typed}
        onChange={(event) => setTyped(event.target.value)}
      />
      <Button type="submit" size="sm">
        {C.add}
      </Button>
      {isLinked ? (
        <S.Quiet type="button" onClick={unlink}>
          {C.removeLink}
        </S.Quiet>
      ) : null}
      <S.Quiet type="button" onClick={onClose}>
        {C.cancel}
      </S.Quiet>
      {isBad ? (
        <S.Bad id={errorId} role="alert">
          {kind.bad}
        </S.Bad>
      ) : null}
    </S.Panel>
  );
}
