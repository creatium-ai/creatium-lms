'use client';

import type { Group, NewGroupBody } from '@open-lms/contracts';
import { SectionCard } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import { fieldsToSend } from '../../../../_form/fields-to-send';
import { useLostSaves } from '../../../../_form/useLostSaves';
import { TouchButton } from '../../../../_ui/TouchButton';
import * as S from '../../_person/styles';
import { useFocusBack } from '../../_person/useFocusBack';
import { changeGroupAction } from '../_actions/actions';
import type { EditResult } from '../_actions/change';
import { GroupFields } from '../_form/GroupFields';
import { useGroupForm, type GroupForm } from '../_form/useGroupForm';
import { ChangeMessage, problemMessage } from './ChangeMessage';
import { busyElsewhere, type GroupChanges } from './useGroupChanges';

interface EditFormProps {
  group: Group;
  changes: GroupChanges;
  onClose: () => void;
}

type Details = Pick<Group, 'name' | 'description'>;

const detailsOf = ({ name, description }: NewGroupBody): Details => ({
  name,
  description: description ?? null,
});

/** Only what this form changed, so nobody else's change is undone. */
const editOf = (mine: Details, opened: Details, lost: readonly Details[]): Partial<Details> =>
  Object.fromEntries(fieldsToSend(mine, opened, lost).map((field) => [field, mine[field]]));

const isUnanswered = (result: EditResult | null): boolean =>
  result?.kind === 'refused' && result.reason === 'unreachable';

function useEditForm({ group, changes, onClose }: EditFormProps): GroupForm {
  // The page can be drawn again with someone else's change while this is open.
  const [opened] = useState(() => detailsOf(group));
  const { lost, lose } = useLostSaves<Details>();
  const initial = { name: group.name, description: group.description ?? '' };
  return useGroupForm(initial, async (body) => {
    const edit = editOf(detailsOf(body), opened, lost);
    if (Object.keys(edit).length === 0) {
      onClose();
      return null;
    }
    const result = await changes.run('details', () => changeGroupAction(group.id, edit));
    if (result?.kind === 'saved') {
      changes.say({ place: 'details', tone: 'done', text: 'Saved.' });
      onClose();
      return null;
    }
    if (isUnanswered(result)) {
      lose(detailsOf(body));
    }
    const problem = result?.kind === 'refused' ? problemMessage('details', result) : null;
    if (problem?.place === 'page') {
      changes.say(problem);
      return null;
    }
    return result;
  });
}

function EditForm(props: EditFormProps): JSX.Element {
  const { changes, onClose } = props;
  const form = useEditForm(props);
  const saving = changes.pending === 'details';
  return (
    <S.Form onSubmit={form.submit} noValidate aria-label="Edit details">
      <GroupFields form={form} />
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
