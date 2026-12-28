'use client';

import type { Group, NewGroupBody } from '@open-lms/contracts';
import { SectionCard } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import type { Heard } from '../../../../_form/save-seen';
import { SavedByOthers } from '../../../../_form/SavedByOthers';
import { useSeen } from '../../../../_form/useSeen';
import { TouchButton } from '../../../../_ui/TouchButton';
import type { Part } from '../../../courses/_form/keep-parts';
import { quoted } from '../../../courses/_form/their-changes';
import * as S from '../../_person/styles';
import { useFocusBack } from '../../_person/useFocusBack';
import { FIELD_COPY } from '../_copy/groups';
import { changeGroupAction } from '../_actions/actions';
import type { EditResult } from '../_actions/change';
import { GroupFields } from '../_form/GroupFields';
import { useGroupForm, type GroupValues } from '../_form/useGroupForm';
import { ChangeMessage, problemMessage } from './ChangeMessage';
import { busyElsewhere, type GroupChanges } from './useGroupChanges';

interface EditFormProps {
  group: Group;
  changes: GroupChanges;
  onClose: () => void;
}

type Details = Pick<Group, 'name' | 'description'>;

const detailsOf = ({ name, description }: NewGroupBody | Group): Details => ({
  name,
  description: description ?? null,
});

const PARTS: readonly Part<Details>[] = [
  { label: FIELD_COPY.name.label, fields: ['name'], say: ({ name }) => quoted(name) },
  {
    label: FIELD_COPY.description.label,
    fields: ['description'],
    say: ({ description }) => quoted(description ?? ''),
  },
];

function heard(result: EditResult | null): Heard<Details> {
  if (result?.kind === 'moved') {
    return { kind: 'moved', now: result.group && detailsOf(result.group) };
  }
  const isUnanswered = result?.kind === 'refused' && result.reason === 'unreachable';
  return { kind: isUnanswered ? 'lost' : 'other' };
}

const formOf = ({ name, description }: Details): GroupValues => ({
  name,
  description: description ?? '',
});

function useEditForm({ group, changes, onClose }: EditFormProps) {
  // The page can be drawn again with someone else's change while this is open.
  const { save, theirs } = useSeen(detailsOf(group));
  const form = useGroupForm(formOf(group), async (body) => {
    const { answer, values } = await save(detailsOf(body), {
      parts: PARTS,
      send: (edit) => changes.run('details', () => changeGroupAction(group.id, edit)),
      hear: heard,
    });
    if (answer === undefined) {
      onClose();
      return null;
    }
    if (answer?.kind === 'saved') {
      changes.say({ place: 'details', tone: 'done', text: 'Saved.' });
      onClose();
      return null;
    }
    if (answer?.kind === 'moved') {
      return { kind: 'go_on', values: formOf(values) };
    }
    const problem = answer && answer.kind !== 'invalid' ? problemMessage('details', answer) : null;
    if (problem?.place === 'page') {
      changes.say(problem);
      return null;
    }
    return answer;
  });
  return { form, theirs };
}

function EditForm(props: EditFormProps): JSX.Element {
  const { changes, onClose } = props;
  const { form, theirs } = useEditForm(props);
  const saving = changes.pending === 'details';
  return (
    <S.Form onSubmit={form.submit} noValidate aria-label="Edit details">
      <GroupFields form={form} />
      <SavedByOthers what="group" theirs={theirs} />
      <S.Buttons>
        <TouchButton
          type="submit"
          loading={saving}
          busyLabel="Saving"
          aria-disabled={busyElsewhere(changes, 'details') || undefined}
        >
          Save
        </TouchButton>
        <TouchButton variant="secondary" disabled={saving} onClick={onClose}>
          Cancel
        </TouchButton>
      </S.Buttons>
    </S.Form>
  );
}

export interface DetailsSectionProps {
  group: Group;
  canEdit: boolean;
  changes: GroupChanges;
}

/** Changing what the group is called. It happens in place, and focus returns to the button. */
export function DetailsSection({ group, canEdit, changes }: DetailsSectionProps): JSX.Element {
  const [open, setOpen] = useState(false);
  // A sync can take the group over while the form is open; there is then nothing to edit.
  const editing = open && canEdit;
  const edit = useFocusBack(editing);
  const start = (): void => {
    changes.say(null);
    setOpen(true);
  };
  if (editing) {
    return (
      <section data-open>
        <SectionCard title="Edit group">
          <S.Stack>
            <EditForm group={group} changes={changes} onClose={() => setOpen(false)} />
            <ChangeMessage changes={changes} place="details" />
          </S.Stack>
        </SectionCard>
      </section>
    );
  }
  return (
    <section>
      {canEdit ? (
        <S.QuietButton
          ref={edit}
          variant="tertiary"
          disabled={changes.pending !== null}
          onClick={start}
        >
          Edit group
        </S.QuietButton>
      ) : null}
      <ChangeMessage changes={changes} place="details" />
    </section>
  );
}
