import type { BadgeGoal } from '@open-lms/contracts';
import { RadioGroup, SearchSelect } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { CoursePicker } from '../../../courses/_assigned/CoursePicker';
import { FORM, GOALS } from '../_copy';
import type { Finished } from '../_state/draft';
import * as S from './styles';
import type { BadgeFormState } from './useBadgeForm';

interface GoalFieldsProps {
  form: BadgeFormState;
  paths: readonly Finished[];
}

/** The learning paths to choose from, with the one that is chosen also when it is not listed. */
function optionsOf(paths: readonly Finished[], chosen: Finished | null) {
  const isListed = chosen === null || paths.some(({ id }) => id === chosen.id);
  const all = isListed ? paths : [chosen, ...paths];
  return all.map(({ id, title }) => ({ value: id, label: title }));
}

function PathField({ form, paths }: GoalFieldsProps): JSX.Element {
  const { draft, set } = form;
  return (
    <SearchSelect
      label={FORM.path}
      placeholder={FORM.choosePath}
      searchLabel={FORM.searchPaths}
      options={optionsOf(paths, draft.path)}
      value={draft.path?.id ?? null}
      onChange={(id) => set({ path: paths.find((path) => path.id === id) ?? draft.path })}
    />
  );
}

/** What gives the badge. A company without learning paths is not asked about them. */
export function GoalFields({ form, paths }: GoalFieldsProps): JSX.Element {
  const { draft, errors, set, changes, countsFromNow } = form;
  const hasPaths = paths.length > 0 || draft.kind === 'path';
  const kinds: BadgeGoal['kind'][] = hasPaths ? ['course', 'path', 'hand'] : ['course', 'hand'];
  return (
    <>
      <RadioGroup
        label={FORM.goal}
        hint={FORM.goalNote}
        error={errors.goal}
        options={kinds.map((value) => ({ value, label: GOALS[value] }))}
        value={draft.kind}
        onChange={(chosen) => set({ kind: kinds.find((kind) => kind === chosen) ?? draft.kind })}
      />
      {draft.kind === 'course' ? (
        <CoursePicker
          picked={draft.course}
          disabled={changes.pending}
          onPick={({ id, title }) => set({ course: { id, title } })}
        />
      ) : null}
      {draft.kind === 'path' ? <PathField form={form} paths={paths} /> : null}
      {countsFromNow ? <S.Soft role="status">{FORM.fromNow}</S.Soft> : null}
    </>
  );
}
