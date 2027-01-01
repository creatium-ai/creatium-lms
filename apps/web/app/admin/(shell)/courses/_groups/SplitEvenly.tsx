import { SplitCourseQuery } from '@open-lms/contracts';
import { TextField } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import { previewSplitAction, saveSplitAction } from './actions';
import type { SplitInto } from './change';
import { GroupDialog, type StepProps } from './GroupDialog';
import { GROUPS_COPY as C, peopleText } from './groups-copy';
import * as S from './styles';
import { useSending } from './useSending';

function useSplit({ courseId, onDone }: StepProps) {
  const [into, setInto] = useState('');
  const [isWrong, setWrong] = useState(false);
  const [groups, setGroups] = useState<SplitInto[] | null>(null);
  const sending = useSending();
  const type = (value: string) => {
    setInto(value);
    setWrong(false);
    // What is shown is what gets saved, so it goes with the number it was made for.
    setGroups(null);
  };
  const preview = async () => {
    const count = SplitCourseQuery.safeParse({ into: into.trim() || undefined });
    setWrong(!count.success);
    if (count.success) {
      const made = await sending.send(() => previewSplitAction(courseId, count.data.into));
      setGroups(made && made.data);
    }
  };
  const save = async (made: SplitInto[]) => {
    const asked = made.map(({ name, people }) => ({
      name,
      personIds: people.map(({ id }) => id),
    }));
    if (await sending.send(() => saveSplitAction(courseId, asked))) {
      onDone(C.saved);
    }
  };
  return { into, type, isWrong, groups, sending, next: () => (groups ? save(groups) : preview()) };
}

const Preview = ({ groups }: { groups: SplitInto[] }): JSX.Element => (
  <>
    <S.Names role="status">{C.previewed}</S.Names>
    {groups.map(({ name, people }) => (
      <S.Part key={name} aria-label={name}>
        <S.Title>
          {name}, {peopleText(people.length)}
        </S.Title>
        <S.Names>{people.map((person) => person.name).join(', ')}</S.Names>
      </S.Part>
    ))}
  </>
);

/** Everyone in the course in as many new groups as asked, seen before it is saved. */
export function SplitEvenly(props: StepProps): JSX.Element {
  const split = useSplit(props);
  return (
    <GroupDialog
      {...props}
      title={C.split}
      sending={split.sending}
      save={split.groups ? C.save : C.preview}
      onSave={() => void split.next()}
    >
      <TextField
        label={C.into}
        hint={C.splitHint}
        placeholder={C.intoExample}
        inputMode="numeric"
        autoComplete="off"
        value={split.into}
        error={split.isWrong ? C.intoWrong : undefined}
        disabled={split.sending.busy}
        onChange={(event) => split.type(event.target.value)}
      />
      {split.groups ? <Preview groups={split.groups} /> : null}
    </GroupDialog>
  );
}
