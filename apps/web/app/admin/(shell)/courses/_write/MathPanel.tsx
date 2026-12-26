'use client';

import { MAX_EQUATION_LENGTH } from '@open-lms/contracts';
import { Button } from '@open-lms/maker-ui';
import type { Editor } from '@tiptap/core';
import { useRef, useState, type FormEvent, type JSX } from 'react';
import { PageMath } from '../../../../_page/PageMath';
import { Preview } from './find-styles';
import { chosenPart } from './inline-parts';
import { keepSelectedBlock } from './put';
import { WRITE_COPY as C } from './write-copy';
import { Field, Panel, Quiet } from './write-styles';

/** Parts of an equation, for someone who does not know the letters for them. */
const PARTS = [
  { label: C.fraction, tex: '\\frac{a}{b}' },
  { label: C.power, tex: 'x^{2}' },
  { label: C.root, tex: '\\sqrt{x}' },
  { label: C.sum, tex: '\\sum_{i=1}^{n} x_i' },
] as const;

interface MathPanelProps {
  editor: Editor;
  onClose: () => void;
}

/** What is typed, and what it does: a new equation at the cursor, or the chosen one anew. */
function useEquation({ editor, onClose }: MathPanelProps) {
  const [isNew] = useState(() => chosenPart(editor)?.name !== 'math');
  const [tex, setTex] = useState(() => (isNew ? '' : String(editor.getAttributes('math').tex)));
  const submit = (event: FormEvent) => {
    event.preventDefault();
    event.stopPropagation();
    const typed = tex.trim();
    if (typed !== '' && isNew) {
      keepSelectedBlock(editor);
    }
    const go = editor.chain().focus();
    if (typed === '') {
      (isNew ? go : go.deleteSelection()).run();
    } else if (isNew) {
      go.insertContent({ type: 'math', attrs: { tex: typed } }).run();
    } else {
      const { to } = editor.state.selection;
      go.updateAttributes('math', { tex: typed }).setTextSelection(to).run();
    }
    onClose();
  };
  const cancel = () => {
    editor.chain().focus().setTextSelection(editor.state.selection.to).run();
    onClose();
  };
  return { isNew, tex, setTex, submit, cancel };
}

/** An equation, typed as LaTeX, with how it will look. */
export function MathPanel(props: MathPanelProps): JSX.Element {
  const { isNew, tex, setTex, submit, cancel } = useEquation(props);
  const input = useRef<HTMLInputElement>(null);
  const add = (part: string) => {
    setTex(`${tex}${tex === '' ? '' : ' '}${part}`);
    input.current?.focus();
  };
  return (
    <Panel onSubmit={submit} aria-label={C.math}>
      <Field
        ref={input}
        autoFocus={isNew}
        aria-label={C.mathTyped}
        placeholder={C.mathHint}
        maxLength={MAX_EQUATION_LENGTH}
        spellCheck={false}
        value={tex}
        onChange={({ target }) => setTex(target.value)}
      />
      <Button type="submit" size="sm">
        {isNew ? C.add : C.change}
      </Button>
      <Quiet type="button" onClick={cancel}>
        {C.cancel}
      </Quiet>
      {PARTS.map(({ label, tex: part }) => (
        <Quiet key={label} type="button" onClick={() => add(part)}>
          {label}
        </Quiet>
      ))}
      {tex.trim() ? (
        <Preview>
          <PageMath tex={tex.trim()} />
        </Preview>
      ) : null}
    </Panel>
  );
}
