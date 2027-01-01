'use client';

import { styled } from '@mui/material/styles';
import { MAX_MEANING_LENGTH, MAX_TERM_LENGTH, type MyGlossary } from '@open-lms/contracts';
import { Button, Notice, TextArea, TextField } from '@open-lms/maker-ui';
import { useState, type FormEvent, type JSX } from 'react';
import { newId } from '../../_ui/new-id';
import { suggestTerm } from '../_client/glossary';
import { GLOSSARY_COPY as C, notSentText } from './copy';
import styles from './glossary.module.css';

/** Its counter stands on the window, which can be dark. */
const Meaning = styled(TextArea)(({ theme }) => ({
  '& [aria-live]': { color: theme.maker.text.secondary },
}));

interface Props {
  courseId: string;
  /** Hears how the glossary is with the suggestion in it. */
  sent: (glossary: MyGlossary) => void;
  back: () => void;
}

function useSuggestion({ courseId, sent }: Props) {
  // One id for as long as the form is open: trying again sends nothing twice.
  const [id] = useState(newId);
  const [term, setTerm] = useState('');
  const [meaning, setMeaning] = useState('');
  const [sending, setSending] = useState(false);
  const [wrong, setWrong] = useState<string | null>(null);
  const words = { term: term.trim(), meaning: meaning.trim() };
  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    if (sending) {
      return;
    }
    setSending(true);
    setWrong(null);
    const result = await suggestTerm(courseId, { id, ...words });
    setSending(false);
    if (result.ok) {
      sent(result.data);
    } else {
      setWrong(notSentText(result.failure));
    }
  };
  const ready = words.term !== '' && words.meaning !== '';
  return { term, setTerm, meaning, setMeaning, sending, wrong, submit, ready };
}

/** A word and what it means, for an author of the course to look at. */
export function SuggestTerm(props: Props): JSX.Element {
  const { sending, wrong, ready, ...form } = useSuggestion(props);
  return (
    <form className={styles.form} onSubmit={(event) => void form.submit(event)}>
      <TextField
        label={C.term}
        placeholder={C.termHint}
        maxLength={MAX_TERM_LENGTH}
        value={form.term}
        disabled={sending}
        onChange={(event) => form.setTerm(event.target.value)}
      />
      <Meaning
        label={C.meaning}
        placeholder={C.meaningHint}
        rows={4}
        maxLength={MAX_MEANING_LENGTH}
        showCounter
        value={form.meaning}
        disabled={sending}
        onChange={(event) => form.setMeaning(event.target.value)}
      />
      <p>{C.who}</p>
      {wrong === null ? null : (
        <div role="alert">
          <Notice tone="warning">{wrong}</Notice>
        </div>
      )}
      <div className={styles.ways}>
        <Button variant="tertiary" type="button" disabled={sending} onClick={props.back}>
          {C.back}
        </Button>
        <Button type="submit" loading={sending} busyLabel="Sending…" disabled={!ready}>
          {C.send}
        </Button>
      </div>
    </form>
  );
}
