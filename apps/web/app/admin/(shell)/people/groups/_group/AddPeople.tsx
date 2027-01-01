'use client';

import type { GroupMembersAdded } from '@open-lms/contracts';
import { Button, Dialog, RemoteSearchSelect, type SelectOption } from '@open-lms/maker-ui';
import { useId, useState, type FormEvent, type JSX } from 'react';
import { TouchButton } from '../../../../_ui/TouchButton';
import * as S from '../../_person/styles';
import { addMembersAction } from '../_actions/actions';
import { ADD_COPY, ADD_HINT } from '../_copy/groups';
import { ChangeMessage, problemMessage } from './ChangeMessage';
import { FIND_PAGE_SIZE } from './find';
import { busyElsewhere, type GroupChanges, type Message } from './useGroupChanges';
import { searchProblem, usePeoplePages } from './usePeoplePages';

const PICK_FIRST = 'Choose a person to add.';

function messageOf({ added, alreadyMembers, notAdded }: GroupMembersAdded, name: string): Message {
  const place = 'add';
  if (added.length > 0) {
    return { place, tone: 'done', text: ADD_COPY.added(name) };
  }
  if (alreadyMembers.length > 0) {
    return { place, tone: 'done', text: ADD_COPY.already(name) };
  }
  return { place, tone: 'problem', text: ADD_COPY[notAdded[0]?.reason ?? 'not_found'](name) };
}

function useAddPerson(groupId: string, changes: GroupChanges) {
  const [picked, setPicked] = useState<SelectOption | null>(null);
  const [error, setError] = useState<string>();
  const loadPage = usePeoplePages((people) => {
    if (
      picked &&
      people.some(({ id, status }) => id === picked.value && status === 'deactivated')
    ) {
      setPicked(null);
      setError(ADD_COPY.deactivated(picked.label));
    }
  });
  const pick = (option: SelectOption): void => {
    setError(undefined);
    setPicked(option);
  };
  const add = async (): Promise<void> => {
    if (picked === null) {
      setError(error ?? PICK_FIRST);
      return;
    }
    const result = await changes.run('add', () => addMembersAction(groupId, [picked.value]));
    if (result?.kind === 'added') {
      changes.say(messageOf(result.outcome, picked.label));
      setPicked(null);
    } else if (result?.kind === 'refused') {
      changes.say(problemMessage('add', result));
    }
  };
  const submit = (event: FormEvent): void => {
    event.preventDefault();
    void add();
  };
  return { picked, pick, error, submit, loadPage };
}

interface AddFormProps {
  id: string;
  groupId: string;
  changes: GroupChanges;
}

/** Finds one person in the organization and adds them by hand. */
function AddForm({ id, groupId, changes }: AddFormProps): JSX.Element {
  const { picked, pick, error, submit, loadPage } = useAddPerson(groupId, changes);
  return (
    <S.Stack>
      <S.Form id={id} aria-label="Add a person to this group" onSubmit={submit}>
        <RemoteSearchSelect
          label="Add a person"
          placeholder="Choose a person"
          hint={ADD_HINT}
          searchLabel="Search people by name or email"
          loadPage={loadPage}
          disabled={changes.pending === 'add'}
          pageSize={FIND_PAGE_SIZE}
          value={picked?.value ?? null}
          valueLabel={picked?.label}
          error={error}
          errorText={searchProblem}
          onChange={(_value, option) => pick(option)}
        />
      </S.Form>
      <ChangeMessage changes={changes} place="add" />
    </S.Stack>
  );
}

/** The way to bring people into the group. It stays open, so several can be added in a row. */
export function AddPeople(props: { groupId: string; changes: GroupChanges }): JSX.Element {
  const { groupId, changes } = props;
  const [open, setOpen] = useState(false);
  const formId = useId();
  const adding = changes.pending === 'add';
  const close = (): void => setOpen(false);
  return (
    <>
      <TouchButton onClick={() => setOpen(true)}>Add people</TouchButton>
      <Dialog
        // A refusal that takes this away is said on the page, under the dialog.
        open={open && changes.message?.place !== 'page'}
        onClose={close}
        title="Add people"
        busy={adding}
        actions={
          <>
            <Button variant="tertiary" disabled={adding} onClick={close}>
              Done
            </Button>
            <Button
              type="submit"
              form={formId}
              loading={adding}
              busyLabel="Adding"
              aria-disabled={busyElsewhere(changes, 'add') || undefined}
            >
              Add to group
            </Button>
          </>
        }
      >
        <AddForm id={formId} groupId={groupId} changes={changes} />
      </Dialog>
    </>
  );
}
