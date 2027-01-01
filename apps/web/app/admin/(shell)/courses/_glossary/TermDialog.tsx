'use client';

import { MAX_MEANING_LENGTH, MAX_TERM_LENGTH, type GlossaryTerm } from '@open-lms/contracts';
import { Button, Dialog, Notice, TextArea, TextField } from '@open-lms/maker-ui';
import { useId, useState, type FormEvent, type JSX } from 'react';
import { newId } from '../../../../_ui/new-id';
import { Form } from '../_form/styles';
import { GLOSSARY_COPY as C } from './copy';
import type { GlossaryCalls } from './load';
import { useSaving } from './useSaving';

interface Props {
  courseId: string;
  /** Null for a new one. */
  item: GlossaryTerm | null;
  /** Whether it was suggested, and nobody has decided on it. */
  waiting: boolean;
  calls: Pick<GlossaryCalls, 'add' | 'save' | 'decline'>;
  close: () => void;
}

function useTerm({ courseId, item, waiting, calls, close }: Props) {
  // One id for as long as the window is open: trying again adds nothing twice.
  const [id] = useState(newId);
  const [term, setTerm] = useState(item?.term ?? '');
  const [meaning, setMeaning] = useState(item?.meaning ?? '');
  const { saving, wrong, run } = useSaving<'save' | 'decline'>(close);
  const words = { term: term.trim(), meaning: meaning.trim() };
  const submit = (event: FormEvent): void => {
    event.preventDefault();
    void run('save', () =>
      item === null
        ? calls.add(courseId, { id, ...words })
        : calls.save(
            { courseId, termId: item.id },
            { ...words, was: { term: item.term, meaning: item.meaning, waiting } },
          ),
    );
  };
  const decline = (): void => {
    if (item !== null) {
      void run('decline', () => calls.decline({ courseId, termId: item.id }));
    }
  };
  const ready = words.term !== '' && words.meaning !== '';
  return { term, setTerm, meaning, setMeaning, saving, wrong, submit, decline, ready };
}

type Draft = ReturnType<typeof useTerm>;

function Fields({ draft }: { draft: Draft }): JSX.Element {
  const disabled = draft.saving !== null;
  return (
    <>
      <TextField
        label={C.term}
        placeholder={C.termHint}
        maxLength={MAX_TERM_LENGTH}
        value={draft.term}
        disabled={disabled}
        onChange={(event) => draft.setTerm(event.target.value)}
      />
      <TextArea
        label={C.meaning}
        placeholder={C.meaningHint}
        rows={4}
        maxLength={MAX_MEANING_LENGTH}
        showCounter
        value={draft.meaning}
        disabled={disabled}
        onChange={(event) => draft.setMeaning(event.target.value)}
      />
    </>
  );
}

function Actions({
  draft,
  form,
  waiting,
  close,
}: { draft: Draft; form: string } & Pick<Props, 'waiting' | 'close'>) {
  const { saving, ready, decline } = draft;
  const busy = saving !== null;
  return (
    <>
      <Button variant="tertiary" disabled={busy} onClick={close}>
        {C.cancel}
      </Button>
      {waiting ? (
        <Button
          variant="secondary"
          disabled={busy}
          loading={saving === 'decline'}
          busyLabel="Declining…"
          onClick={decline}
        >
          {C.decline}
        </Button>
      ) : null}
      <Button
        type="submit"
        form={form}
        loading={saving === 'save'}
        busyLabel="Saving…"
        disabled={!ready || saving === 'decline'}
      >
        {waiting ? C.accept : C.save}
      </Button>
    </>
  );
}

const titleOf = ({ item, waiting }: Props): string => {
  if (item === null) {
    return C.newTitle;
  }
  return waiting ? C.reviewTitle : C.editTitle;
};

/** Writes a new term, changes one, or decides on one that was suggested. */
export function TermDialog(props: Props): JSX.Element {
  const { waiting, close } = props;
  const form = useId();
  const draft = useTerm(props);
  return (
    <Dialog
      open
      size="form"
      title={titleOf(props)}
      description={waiting ? C.reviewAbout : undefined}
      busy={draft.saving !== null}
      onClose={close}
      actions={<Actions {...{ draft, form, waiting, close }} />}
    >
      <Form id={form} data-in-dialog onSubmit={draft.submit}>
        <Fields draft={draft} />
        {draft.wrong === null ? null : (
          <div role="alert">
            <Notice tone="warning">{draft.wrong}</Notice>
          </div>
        )}
      </Form>
    </Dialog>
  );
}
