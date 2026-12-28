'use client';

import { MAX_PAGE_LENGTH, type PageDoc } from '@open-lms/contracts';
import { Button, Dialog, TextArea } from '@open-lms/maker-ui';
import { useRef, useState, type JSX } from 'react';
import { UNKEPT } from './clean-media';
import { glossary } from './templates';
import { STATE_TEXT, WRITE_COPY as C } from './write-copy';

interface GlossaryProps {
  onCreate: (doc: PageDoc) => void;
  onCancel: () => void;
}

/** Accept typed lines or two columns pasted from a spreadsheet. */
function readGlossary(text: string): PageDoc | string {
  if (text.length > MAX_PAGE_LENGTH) {
    return STATE_TEXT.too_long;
  }
  const entries = [];
  for (const [index, line] of text.replace(UNKEPT, '').split('\n').entries()) {
    if (!line.trim()) {
      continue;
    }
    const split = line.search(/[:\t]/);
    const term = line.slice(0, split).trim();
    const definition = line.slice(split + 1).trim();
    if (split < 0 || !term || !definition) {
      return `Check line ${index + 1}. Enter both a term and a definition.`;
    }
    entries.push({ term, definition });
  }
  if (!entries.length) {
    return 'Enter at least one term and definition.';
  }
  const doc = glossary(entries);
  return JSON.stringify(doc).length <= MAX_PAGE_LENGTH ? doc : STATE_TEXT.too_long;
}

export function Glossary({ onCreate, onCancel }: GlossaryProps): JSX.Element {
  const field = useRef<HTMLTextAreaElement>(null);
  const [error, setError] = useState<string>();
  const create = () => {
    const result = readGlossary(field.current?.value ?? '');
    if (typeof result === 'string') {
      setError(result);
      field.current?.focus();
    } else {
      onCreate(result);
    }
  };
  return (
    <Dialog
      open
      title={C.glossary}
      onClose={onCancel}
      actions={
        <>
          <Button variant="secondary" onClick={onCancel}>
            {C.cancel}
          </Button>
          <Button onClick={create}>Create glossary</Button>
        </>
      }
    >
      <TextArea
        ref={field}
        label="Terms and definitions"
        hint="Use one line per term. Separate the definition with a colon."
        placeholder={
          'Orbit: The path of an object around another.\nAxis: The line an object spins around.'
        }
        rows={7}
        error={error}
        onChange={() => setError(undefined)}
      />
    </Dialog>
  );
}
