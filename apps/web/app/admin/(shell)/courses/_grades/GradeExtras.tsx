import { styled } from '@mui/material/styles';
import { MAX_GRADE_CATEGORIES, MAX_GRADE_LEVELS } from '@open-lms/contracts';
import { TextField } from '@open-lms/maker-ui';
import { useId, useState, type JSX } from 'react';
import { TextButton } from '../_modules/_add/add-styles';
import { NamedNumbers } from './NamedNumbers';
import { extrasText, withCategories, type Problem } from './policy';
import type { GradesState } from './use-grades';

const Parts = styled('div')(({ theme }) => ({ display: 'grid', gap: theme.maker.space.xl }));

const COPY = {
  none: 'No pass grade, categories or levels.',
  noneAlone: 'No levels.',
  pass: 'Pass grade in percent',
  passHint:
    'Completes the course only at this grade or above, once all required lessons are done. Nobody loses a completion.',
} as const;

const PROBLEMS = {
  pass: 'Use a whole number from 1 to 100, or leave it empty.',
  categories: 'Give each category its own name, and a weight from 0 to 100.',
  levels: 'Give each level its own name. Start the first at 0, and each next one higher.',
} as const;
type ExtraProblem = keyof typeof PROBLEMS;

const isExtra = (problem: Problem | null): problem is ExtraProblem =>
  problem !== null && Object.hasOwn(PROBLEMS, problem);

interface PartProps {
  state: GradesState;
}

const problemIn = ({ problem }: GradesState, part: ExtraProblem): string | null =>
  problem === part ? PROBLEMS[part] : null;

const PassGrade = ({ state }: PartProps): JSX.Element => (
  <TextField
    label={COPY.pass}
    hint={COPY.passHint}
    placeholder="70"
    inputMode="numeric"
    maxLength={3}
    disabled={state.saving}
    value={state.draft.pass}
    error={problemIn(state, 'pass') ?? undefined}
    onChange={({ target }) => state.edit({ pass: target.value })}
  />
);

const Categories = ({ state }: PartProps): JSX.Element => (
  <NamedNumbers
    title="Categories"
    hint="Lessons that count together. The number is what a category counts next to the others."
    one="Category"
    number="Weight of"
    placeholders={{ name: 'Practice', number: '1' }}
    start="1"
    most={MAX_GRADE_CATEGORIES}
    problem={problemIn(state, 'categories')}
    rows={state.draft.categories}
    disabled={state.saving}
    onChange={(rows) => state.edit(withCategories(state.draft, rows))}
  />
);

const Levels = ({ state }: PartProps): JSX.Element => (
  <NamedNumbers
    title="Levels"
    hint="A name for the grade, shown beside it. The number is the lowest percentage with that name."
    one="Level"
    number="Lowest percentage of"
    placeholders={{ name: 'Developing', number: '60' }}
    start={state.draft.levels.length === 0 ? '0' : ''}
    most={MAX_GRADE_LEVELS}
    problem={problemIn(state, 'levels')}
    rows={state.draft.levels}
    disabled={state.saving}
    onChange={(levels) => state.edit({ levels })}
  />
);

function Extras({ state, weighs }: PartProps & { weighs: boolean }): JSX.Element {
  const id = useId();
  const [isWanted, setWanted] = useState(false);
  // What has to be put right is never behind a button.
  const isOpen = isWanted || isExtra(state.problem);
  return (
    <>
      <p>
        {extrasText(state.draft) ?? (weighs ? COPY.none : COPY.noneAlone)}{' '}
        <TextButton
          type="button"
          aria-expanded={isOpen}
          aria-controls={isOpen ? id : undefined}
          aria-label={isOpen ? 'Hide more grade settings' : 'Change more grade settings'}
          onClick={() => setWanted(!isWanted)}
        >
          {isOpen ? 'Hide' : 'Change'}
        </TextButton>
      </p>
      {isOpen ? (
        <Parts id={id}>
          {weighs ? (
            <>
              <PassGrade state={state} />
              <Categories state={state} />
            </>
          ) : null}
          <Levels state={state} />
        </Parts>
      ) : null}
    </>
  );
}

/** What a course may add to its grade, in a line until someone asks for it. */
export const GradeExtras = (props: PartProps & { weighs: boolean }): JSX.Element | null =>
  props.state.draft.enabled && props.state.saved.lessons.length > 0 ? <Extras {...props} /> : null;
