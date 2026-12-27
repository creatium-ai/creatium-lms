'use client';

import { MAX_EQUATION_LENGTH } from '@open-lms/contracts';
import { Button } from '@open-lms/maker-ui';
import type { Editor } from '@tiptap/core';
import { useRef, type JSX } from 'react';
import { PageMath } from '../../../../_page/PageMath';
import { Preview } from './find-styles';
import { usePart } from './use-part';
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

/** An equation, typed as LaTeX, with how it will look. */
export function MathPanel(props: MathPanelProps): JSX.Element {
  const equation = usePart({ ...props, name: 'math', key: 'tex' });
  const { isNew, typed: tex, setTyped: setTex, submit, cancel } = equation;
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
