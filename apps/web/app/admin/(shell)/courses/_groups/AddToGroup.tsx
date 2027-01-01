'use client';

import type { CourseGroups } from '@open-lms/contracts';
import { Button, Dialog, SearchSelect } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import { saveCourseGroupAction } from './actions';
import { NameField, Problem } from './GroupDialog';
import { addedText, addTitle, GROUPS_COPY as C, peopleText, whyText } from './groups-copy';
import * as S from './styles';
import { useCourseGroups } from './useCourseGroups';
import { useSending } from './useSending';

/** The choice that makes a group. */
const NEW = 'new';

export interface AddToGroupProps {
  courseId: string;
  people: readonly { userId: string }[];
  onClose: () => void;
  onAdded: (words: string) => void;
}

const optionsOf = (lists: CourseGroups | null) => [
  ...(lists?.groups ?? []).map(({ id, name, people }) => ({
    value: id,
    label: name,
    description: peopleText(people),
  })),
  { value: NEW, label: C.aNewGroup },
];

function useAdding({ courseId, people, onAdded }: AddToGroupProps) {
  const { lists, failed } = useCourseGroups(courseId);
  const [picked, pick] = useState<string | null>(null);
  const [name, setName] = useState('');
  const sending = useSending();
  // Without any group there is only one thing to do.
  const choice = picked ?? (lists?.groups.length === 0 ? NEW : null);
  const isNew = choice === NEW;
  const place = isNew ? name.trim() : lists?.groups.find(({ id }) => id === choice)?.name;
  const add = async () => {
    if (!choice || !place) {
      return;
    }
    const personIds = people.map(({ userId }) => userId);
    const change = { ...(isNew ? { name: place } : {}), add: personIds };
    if (await sending.send(() => saveCourseGroupAction(courseId, isNew ? null : choice, change))) {
      onAdded(addedText(people.length, place));
    }
  };
  return { lists, failed, choice, pick, isNew, name, setName, place, sending, add };
}

/** Which group, and its name when it is made here. */
function Fields({ form }: { form: ReturnType<typeof useAdding> }): JSX.Element {
  return (
    <>
      <SearchSelect
        label={C.which}
        placeholder={form.lists || form.failed ? C.chooseGroup : C.loading}
        searchLabel={C.searchGroups}
        options={optionsOf(form.lists)}
        value={form.choice}
        disabled={form.sending.busy || form.lists === null}
        onChange={form.pick}
      />
      {form.isNew ? (
        <NameField
          value={form.name}
          placeholder={C.groupExample}
          disabled={form.sending.busy}
          onChange={form.setName}
        />
      ) : null}
    </>
  );
}

/** The people chosen in the list, into one group of the course. */
export function AddToGroup(props: AddToGroupProps): JSX.Element {
  const { people, onClose } = props;
  const form = useAdding(props);
  const { busy } = form.sending;
  const problem = form.sending.problem ?? (form.failed && whyText(form.failed));
  const actions = (
    <>
      <Button variant="tertiary" disabled={busy} onClick={onClose}>
        {C.cancel}
      </Button>
      <Button
        disabled={!form.place}
        loading={busy}
        busyLabel={C.adding}
        onClick={() => void form.add()}
      >
        {C.add}
      </Button>
    </>
  );
  return (
    <Dialog open title={addTitle(people.length)} busy={busy} onClose={onClose} actions={actions}>
      <S.Form onSubmit={(event) => event.preventDefault()}>
        <Problem text={problem} />
        <Fields form={form} />
      </S.Form>
    </Dialog>
  );
}
