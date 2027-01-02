'use client';

import type { Editor } from '@tiptap/core';
import { MAX_BUTTON_LENGTH } from '@open-lms/contracts';
import { Button } from '@open-lms/maker-ui';
import { useId, useState, type JSX, type KeyboardEvent } from 'react';
import { pasteEmbed } from '../_form/link-shown';
import { embedOf, framedPart, linkOf, videoOf } from './addresses';
import { putPart } from './put';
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
  putPart(editor, { type: 'video', attrs: { url } });

const putEmbed = (editor: Editor, url: string): void => putPart(editor, framedPart(url));

const putButton = (editor: Editor, url: string, label: string): void =>
  putPart(editor, { type: 'button', attrs: { label, url } });

const KINDS = {
  link: { label: C.linkAddress, hint: 'https://', bad: C.linkBad, read: linkOf, put: putLink },
  video: {
    label: C.videoAddress,
    hint: C.videoHint,
    bad: C.videoBad,
    read: videoOf,
    put: putVideo,
  },
  embed: {
    label: C.embedAddress,
    hint: C.embedHint,
    bad: C.embedBad,
    read: embedOf,
    put: putEmbed,
  },
  button: {
    label: C.linkAddress,
    hint: 'https://',
    bad: C.linkBad,
    read: linkOf,
    put: putButton,
  },
} as const;

export type AddressKind = keyof typeof KINDS;

export interface AddressPanelProps {
  editor: Editor;
  panel: AddressKind;
  onClose: () => void;
}

/** What is typed in the panel, and what its buttons do with it. */
function useAddress({ editor, panel, onClose }: AddressPanelProps) {
  const kind = KINDS[panel];
  const isLinked = panel === 'link' && editor.isActive('link');
  const [typed, setTyped] = useState(isLinked ? String(editor.getAttributes('link').href) : '');
  const [label, setLabel] = useState('');
  const [bad, setBad] = useState<string | null>(null);
  const submit = () => {
    const address = kind.read(typed);
    const isNameless = panel === 'button' && label.trim() === '';
    const badAddress = address === null ? kind.bad : null;
    setBad(isNameless ? C.buttonBad : badAddress);
    if (address !== null && !isNameless) {
      kind.put(editor, address, label.trim());
      onClose();
    }
  };
  const unlink = () => {
    editor.chain().focus().extendMarkRange('link').unsetLink().run();
    onClose();
  };
  return { kind, isLinked, typed, setTyped, label, setLabel, bad, submit, unlink };
}

type FieldsProps = Pick<AddressPanelProps, 'panel'> &
  Omit<ReturnType<typeof useAddress>, 'submit' | 'unlink' | 'isLinked'>;

/** The address, after what the button says for a button. */
function Fields({ panel, kind, bad, errorId, ...asked }: FieldsProps & { errorId: string }) {
  const isNameless = bad === C.buttonBad;
  const of = (isBad: boolean) => ({
    autoComplete: 'off',
    'aria-invalid': isBad || undefined,
    'aria-describedby': isBad ? errorId : undefined,
  });
  return (
    <>
      {panel === 'button' ? (
        <S.Field
          {...of(isNameless)}
          autoFocus
          aria-label={C.buttonLabel}
          placeholder={C.buttonLabel}
          maxLength={MAX_BUTTON_LENGTH}
          value={asked.label}
          onChange={(event) => asked.setLabel(event.target.value)}
        />
      ) : null}
      <S.Field
        {...of(bad !== null && !isNameless)}
        // It was asked for by a press on its tool.
        autoFocus={panel !== 'button'}
        aria-label={kind.label}
        placeholder={kind.hint}
        inputMode="url"
        value={asked.typed}
        onPaste={pasteEmbed(asked.setTyped)}
        onChange={(event) => asked.setTyped(event.target.value)}
      />
    </>
  );
}

/** Asks for what a link, a video, an embed or a button needs, with the page still in sight. */
export function AddressPanel(props: AddressPanelProps): JSX.Element {
  const { panel, onClose } = props;
  const errorId = useId();
  const { isLinked, submit, unlink, ...asked } = useAddress(props);
  const onKey = (event: KeyboardEvent) => {
    // The keys of somebody who still composes a word are for that word.
    if (event.nativeEvent.isComposing) {
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
      props.editor.view.focus();
    } else if (event.key === 'Enter' && event.target instanceof HTMLInputElement) {
      // The editor can be in a form of its own, which this is not part of.
      event.preventDefault();
      submit();
    }
  };
  return (
    <S.Panel as="div" role="group" aria-label={asked.kind.label} onKeyDown={onKey}>
      <Fields panel={panel} errorId={errorId} {...asked} />
      <Button type="button" size="sm" onClick={submit}>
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
      {asked.bad === null ? null : (
        <S.Bad id={errorId} role="alert">
          {asked.bad}
        </S.Bad>
      )}
    </S.Panel>
  );
}
