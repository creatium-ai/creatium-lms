import { COURSE_GROUP_LIMITS, type CourseGroup } from '@open-lms/contracts';
import { useState, type JSX } from 'react';
import { deleteCourseGroupAction, saveCourseGroupAction } from './actions';
import { GroupDialog, NameField, type StepProps } from './GroupDialog';
import { GroupPeople, type Moves } from './GroupPeople';
import { GROUPS_COPY as C } from './groups-copy';
import { useSending } from './useSending';

const idsThat = (moves: Moves, on: boolean): string[] =>
  [...moves].filter(([, is]) => is === on).map(([id]) => id);

/** What was changed. Undefined when nothing was. */
function changeOf(group: CourseGroup | null, name: string, moves: Moves) {
  const isRenamed = name !== (group?.name ?? '');
  if (!isRenamed && moves.size === 0) {
    return undefined;
  }
  return {
    ...(isRenamed ? { name, ...(group ? { was: group.name } : {}) } : {}),
    add: idsThat(moves, true),
    remove: idsThat(moves, false),
  };
}

function useGroup({ courseId, group, onBack, onDone }: OneGroupProps) {
  const [name, setName] = useState(group?.name ?? '');
  const [moves, setMoves] = useState<Moves>(new Map());
  const [isMissing, setMissing] = useState(false);
  const sending = useSending();
  const save = async () => {
    const asked = name.trim();
    setMissing(asked === '');
    if (asked === '') {
      return;
    }
    if (moves.size > COURSE_GROUP_LIMITS.people) {
      sending.say(C.tooManyPeople);
      return;
    }
    const change = changeOf(group, asked, moves);
    if (!change) {
      onBack();
      return;
    }
    const id = group?.id ?? null;
    if (await sending.send(() => saveCourseGroupAction(courseId, id, change))) {
      onDone(C.saved);
    }
  };
  const remove = async (gone: CourseGroup) => {
    if (await sending.send(() => deleteCourseGroupAction(courseId, gone))) {
      onDone(C.deleted);
    }
  };
  return { name, setName, moves, setMoves, isMissing, sending, save, remove };
}

interface OneGroupProps extends StepProps {
  /** Null for a new one. */
  group: CourseGroup | null;
}

/** The name of one group and who is in it, saved together. */
export function OneGroup(props: OneGroupProps): JSX.Element {
  const { courseId, group } = props;
  const form = useGroup(props);
  const { busy } = form.sending;
  const deletes = group && {
    name: group.name,
    label: C.deleteGroup,
    body: C.deleteGroupBody,
    onDelete: () => void form.remove(group),
  };
  return (
    <GroupDialog
      {...props}
      title={group ? C.editGroup : C.newGroup}
      sending={form.sending}
      deletes={deletes ?? undefined}
      onSave={() => void form.save()}
    >
      <NameField
        value={form.name}
        placeholder={C.groupExample}
        error={form.isMissing && form.name.trim() === '' ? C.nameMissing : undefined}
        disabled={busy}
        onChange={form.setName}
      />
      <GroupPeople
        {...{ courseId, group }}
        moves={form.moves}
        onMove={form.setMoves}
        disabled={busy}
      />
    </GroupDialog>
  );
}
