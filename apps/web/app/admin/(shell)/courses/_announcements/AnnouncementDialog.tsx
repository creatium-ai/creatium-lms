'use client';

import {
  MAX_ANNOUNCEMENT_TEXT,
  MAX_ANNOUNCEMENT_TITLE,
  type CourseAnnouncement,
} from '@open-lms/contracts';
import { Button, Checkbox, Dialog, Notice, TextArea, TextField } from '@open-lms/maker-ui';
import { useId, useState, type FormEvent, type JSX } from 'react';
import { newId } from '../../../../_ui/new-id';
import { unlessOld } from '../../../../_update/old-page';
import { Form } from '../_form/styles';
import { ANNOUNCEMENTS_COPY as C, wrongText } from './copy';
import type { AnnouncementCalls } from './useAnnouncements';

interface Props {
  courseId: string;
  published: boolean;
  /** Whether this person may send notifications. Without it the choice is not shown. */
  maySend: boolean;
  /** Null for a new one. */
  item: CourseAnnouncement | null;
  calls: Pick<AnnouncementCalls, 'add' | 'edit'>;
  close: () => void;
}

function useDraft({ courseId, item, calls, close }: Props) {
  // One id for as long as the window is open: trying again adds and sends nothing twice.
  const [id] = useState(newId);
  const [title, setTitle] = useState(item?.title ?? '');
  const [text, setText] = useState(item?.text ?? '');
  const [notify, setNotify] = useState(false);
  const [saving, setSaving] = useState(false);
  const [wrong, setWrong] = useState<string | null>(null);
  const send = () => {
    const words = { title: title.trim(), text: text.trim() };
    return item === null
      ? calls.add(courseId, { id, ...words, notify })
      : calls.edit(
          { courseId, announcementId: item.id },
          { ...words, was: { title: item.title, text: item.text } },
        );
  };
  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    if (saving) {
      return;
    }
    setSaving(true);
    setWrong(null);
    const result = await unlessOld(send(), { kind: 'lost' });
    setSaving(false);
    if (result?.kind === 'saved') {
      close();
    } else if (result !== null) {
      setWrong(wrongText(result.kind));
    }
  };
  const ready = title.trim() !== '' && text.trim() !== '';
  return { title, setTitle, text, setText, notify, setNotify, saving, wrong, submit, ready };
}

type Draft = ReturnType<typeof useDraft>;

type FieldsProps = Pick<Props, 'item' | 'published' | 'maySend'> & { draft: Draft };

function Fields({ draft, item, published, maySend }: FieldsProps) {
  return (
    <>
      <TextField
        label={C.titleLabel}
        placeholder={C.titleHint}
        maxLength={MAX_ANNOUNCEMENT_TITLE}
        value={draft.title}
        disabled={draft.saving}
        onChange={(event) => draft.setTitle(event.target.value)}
      />
      <TextArea
        label={C.textLabel}
        placeholder={C.textHint}
        rows={6}
        maxLength={MAX_ANNOUNCEMENT_TEXT}
        showCounter
        value={draft.text}
        disabled={draft.saving}
        onChange={(event) => draft.setText(event.target.value)}
      />
      {item === null && maySend ? (
        <Checkbox
          label={C.notify}
          description={published ? C.notifyAbout : C.notifyDraft}
          checked={draft.notify}
          disabled={draft.saving || !published}
          onChange={draft.setNotify}
        />
      ) : null}
    </>
  );
}

/** Writes a new announcement, or changes one. It is there for as long as it is open. */
export function AnnouncementDialog(props: Props): JSX.Element {
  const { item, close, published, maySend } = props;
  const form = useId();
  const draft = useDraft(props);
  const { saving, wrong, ready } = draft;
  return (
    <Dialog
      open
      size="form"
      title={item === null ? C.newTitle : C.editTitle}
      description={item?.sent ? C.editSent : undefined}
      busy={saving}
      onClose={close}
      actions={
        <>
          <Button variant="tertiary" disabled={saving} onClick={close}>
            {C.cancel}
          </Button>
          <Button type="submit" form={form} loading={saving} busyLabel="Saving…" disabled={!ready}>
            {item === null ? C.post : C.save}
          </Button>
        </>
      }
    >
      <Form id={form} data-in-dialog onSubmit={(event) => void draft.submit(event)}>
        <Fields {...{ draft, item, published, maySend }} />
        {wrong === null ? null : (
          <div role="alert">
            <Notice tone="warning">{wrong}</Notice>
          </div>
        )}
      </Form>
    </Dialog>
  );
}
