import type { CourseGroup, CourseGroupSet } from '@open-lms/contracts';
import { Checkbox } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import * as Enrol from '../_enrol/styles';
import { deleteGroupSetAction, saveGroupSetAction } from './actions';
import { GroupDialog, NameField, type StepProps } from './GroupDialog';
import { GROUPS_COPY as C, peopleText } from './groups-copy';
import * as S from './styles';
import { useSending } from './useSending';

const FEWEST = 2;

const sameGroups = (one: readonly string[], other: readonly string[]): boolean =>
  one.length === other.length && one.every((id) => other.includes(id));

interface OneSetProps extends StepProps {
  /** Null for a new one. */
  set: CourseGroupSet | null;
  groups: CourseGroup[];
}

function useSet({ courseId, set, onDone }: OneSetProps) {
  const [name, setName] = useState(set?.name ?? '');
  const [chosen, setChosen] = useState<readonly string[]>(set?.groupIds ?? []);
  const [isMissing, setMissing] = useState(false);
  const sending = useSending();
  const save = async () => {
    const asked = name.trim();
    setMissing(asked === '');
    // Groups that were deleted can leave fewer. Such a set can still get another name.
    const isSameGroups = set !== null && sameGroups(chosen, set.groupIds);
    if (chosen.length < FEWEST && !isSameGroups) {
      sending.say(C.tooFew);
      return;
    }
    if (asked === '') {
      return;
    }
    const was = set ? { was: { name: set.name, groupIds: set.groupIds } } : {};
    const change = { name: asked, ...(!isSameGroups && { groupIds: [...chosen] }), ...was };
    if (await sending.send(() => saveGroupSetAction(courseId, set?.id ?? null, change))) {
      onDone(C.saved);
    }
  };
  const remove = async (gone: CourseGroupSet) => {
    if (await sending.send(() => deleteGroupSetAction(courseId, gone))) {
      onDone(C.deleted);
    }
  };
  const choose = (id: string, on: boolean) =>
    setChosen(on ? [...chosen, id] : chosen.filter((one) => one !== id));
  return { name, setName, chosen, choose, isMissing, sending, save, remove };
}

interface GroupsProps {
  groups: CourseGroup[];
  form: ReturnType<typeof useSet>;
}

function Groups({ groups, form }: GroupsProps): JSX.Element {
  return (
    <S.Part aria-label={C.choose}>
      <S.Title>{C.choose}</S.Title>
      <Enrol.People>
        {groups.map(({ id, name, people }) => (
          <li key={id}>
            <Checkbox
              row
              label={name}
              description={peopleText(people)}
              checked={form.chosen.includes(id)}
              disabled={form.sending.busy}
              onChange={(on) => form.choose(id, on)}
            />
          </li>
        ))}
      </Enrol.People>
    </S.Part>
  );
}

/** The name of a set and the groups in it. */
export function OneSet(props: OneSetProps): JSX.Element {
  const { set, groups } = props;
  const form = useSet(props);
  const { busy } = form.sending;
  const deletes = set && {
    name: set.name,
    label: C.deleteSet,
    body: C.deleteSetBody,
    onDelete: () => void form.remove(set),
  };
  return (
    <GroupDialog
      {...props}
      title={set ? C.editSet : C.newSet}
      sending={form.sending}
      deletes={deletes ?? undefined}
      onSave={() => void form.save()}
    >
      <NameField
        value={form.name}
        placeholder={C.setExample}
        error={form.isMissing && form.name.trim() === '' ? C.nameMissing : undefined}
        disabled={busy}
        onChange={form.setName}
      />
      <Groups {...{ groups, form }} />
    </GroupDialog>
  );
}
