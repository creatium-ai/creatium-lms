'use client';

import {
  GROUP_MODES,
  GroupMode,
  type GroupSetChoice,
  type ShownLessonGroups,
} from '@open-lms/contracts';
import { Select } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import {
  COLLECTION_COPY as C,
  GROUP_LABEL,
  GROUP_MEANS,
  withoutGroupText,
} from './collection-copy';
import { useGroupSets } from './GroupSets';
import type { CollectionForm } from './useCollection';

const TOGETHER = 'together';
const optionOf = (mode: GroupMode) => ({ value: mode, label: GROUP_LABEL[mode] });

interface SetFieldProps {
  groups: ShownLessonGroups;
  sets: readonly GroupSetChoice[];
  changesSet: boolean;
  onChange: (setId: string) => void;
}

/** Which groups it is about, and how many people are in none of them. */
function SetField({ groups, sets, changesSet, onChange }: SetFieldProps): JSX.Element {
  const chosen = sets.find(({ id }) => id === groups.setId);
  const means = chosen ? withoutGroupText(chosen.withoutGroup) : C.setGone;
  return (
    <Select
      label={C.whichSet}
      placeholder={C.chooseSet}
      options={sets.map(({ id, name }) => ({ value: id, label: name }))}
      value={chosen?.id ?? null}
      hint={changesSet ? `${means} ${C.staysInOldGroup}` : means}
      onChange={onChange}
    />
  );
}

interface ModeFieldProps {
  groups: ShownLessonGroups | undefined;
  /** The set it is for, or would be. Without one it stays as it is, or is for everybody again. */
  setId: string | null;
  opensGroups: boolean;
  onChange: (groups: ShownLessonGroups | undefined) => void;
}

/** What groups see of each other. */
function ModeField({ groups, setId, opensGroups, onChange }: ModeFieldProps): JSX.Element {
  const modes = GROUP_MODES.filter((mode) => setId !== null || mode === groups?.mode);
  const means = groups && setId === null ? C.setGone : groups && GROUP_MEANS[groups.mode];
  const hint = [means, opensGroups && C.staysInGroup].filter(Boolean).join(' ');
  return (
    <Select
      label={C.groups}
      options={[{ value: TOGETHER, label: C.together }, ...modes.map(optionOf)]}
      value={groups?.mode ?? TOGETHER}
      hint={hint || undefined}
      onChange={(value) => {
        const mode = GroupMode.safeParse(value);
        onChange(mode.success ? { mode: mode.data, setId } : undefined);
      }}
    />
  );
}

/** Whether groups do the lesson together. Asked only where the course has a set of groups. */
export function GroupFields({ form }: { form: CollectionForm }): JSX.Element | null {
  const { values, set, opensGroups, changesSet } = form;
  const { groups, seenBy } = values;
  const sets = useGroupSets();
  // Nobody reads what others add, so there is nothing to part. What was chosen before is kept.
  if (seenBy !== 'everyone' || (sets.length === 0 && !groups)) {
    return null;
  }
  const change = (next: ShownLessonGroups | undefined) => set({ groups: next });
  const setId = groups?.setId ?? sets[0]?.id ?? null;
  return (
    <>
      <ModeField groups={groups} setId={setId} opensGroups={opensGroups} onChange={change} />
      {groups && sets.length > 0 ? (
        <SetField
          groups={groups}
          sets={sets}
          changesSet={changesSet}
          onChange={(id) => change({ ...groups, setId: id })}
        />
      ) : null}
    </>
  );
}
