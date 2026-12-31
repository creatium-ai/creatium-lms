'use client';

import { MAX_TITLE_LENGTH } from '@open-lms/contracts';
import { Button, Dialog, TextField } from '@open-lms/maker-ui';
import { useId, useState, type FormEvent } from 'react';
import { AssessmentSkills } from '../../_form/AssessmentSkills';
import { Form } from '../../_form/styles';
import type { LibraryCard } from '../load';
import { changeItemAction } from './actions';
import { CHANGE_COPY as C, notChanged } from './change-copy';

interface Props {
  item: LibraryCard & { assessment: NonNullable<LibraryCard['assessment']> };
  close: () => void;
  saved: (title: string) => void;
}

function useAssessment({ item, saved }: Props) {
  const [title, rename] = useState(item.title);
  const [ids, choose] = useState(item.assessment.skillIds ?? []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const { toolId, url, skillIds } = item.assessment;
  const changed = ids.join() !== (skillIds ?? []).join();
  const disabled = !title.trim() || (!changed && title.trim() === item.title);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || disabled) {
      return;
    }
    setBusy(true);
    const content = { kind: 'lti', toolId, url, activity: 'assessment', skillIds: ids };
    try {
      const answer = await changeItemAction(item.id, {
        seenUpdatedAt: item.updatedAt,
        ...(title.trim() !== item.title && { title: title.trim() }),
        ...(changed && { content }),
      });
      if (answer.kind === 'changed') {
        saved(answer.title);
        return;
      }
      setError(
        answer.kind === 'changed_elsewhere' || answer.kind === 'invalid'
          ? 'This item changed. Reopen it and try again.'
          : notChanged(answer),
      );
    } catch {
      setError('Could not confirm the change. Check the library.');
    }
    setBusy(false);
  }
  return { title, rename, ids, choose, busy, disabled, error, submit };
}

export function EditAssessmentDialog(props: Props) {
  const id = useId();
  const { title, rename, ids, choose, busy, disabled, error, submit } = useAssessment(props);
  return (
    <Dialog
      open
      title={props.item.title}
      description={C.editNote}
      busy={busy}
      onClose={props.close}
      actions={
        <>
          <Button variant="tertiary" disabled={busy} onClick={props.close}>
            Cancel
          </Button>
          <Button type="submit" form={id} disabled={disabled} loading={busy}>
            Save
          </Button>
        </>
      }
    >
      <Form id={id} data-in-dialog onSubmit={(event) => void submit(event)}>
        <TextField
          label="Title"
          value={title}
          maxLength={MAX_TITLE_LENGTH}
          readOnly={busy}
          onChange={(event) => rename(event.target.value)}
        />
        <AssessmentSkills skillIds={ids} disabled={busy} onChange={choose} />
        {error && <div role="alert">{error}</div>}
      </Form>
    </Dialog>
  );
}
