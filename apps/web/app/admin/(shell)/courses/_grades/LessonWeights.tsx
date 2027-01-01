import { styled } from '@mui/material/styles';
import { Select, TextField } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { shareTexts } from '../../../../_grades/words';
import { categoriesOf, lessonsOf, weightOf } from './policy';
import type { GradesState } from './use-grades';

const FIELD = 96;
const CATEGORY = 180;

const List = styled('ul')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.md,
  margin: 0,
  padding: 0,
  listStyle: 'none',
  '& > li': { display: 'flex', alignItems: 'center', gap: theme.maker.space.md },
  '& > li > div:first-of-type': { flex: 1, minWidth: 0, overflowWrap: 'anywhere' },
  [theme.breakpoints.down('sm')]: {
    '&[data-grouped] > li': { flexWrap: 'wrap', gap: theme.maker.space.sm },
    '&[data-grouped] > li > div:first-of-type': { flexBasis: '100%' },
  },
}));
const Title = styled('span')(({ theme }) => ({ ...theme.typography.label, display: 'block' }));
const Share = styled('span')(({ theme }) => ({
  ...theme.typography.bodySm,
  color: theme.maker.text.secondary,
  fontVariantNumeric: 'tabular-nums',
}));
const Field = styled('div')({ flex: 'none', width: FIELD });
const Place = styled('div')({ flex: `0 1 ${CATEGORY}px`, minWidth: 0 });

const NOT_A_WEIGHT = 'Use a whole number from 0 to 100.';

interface LessonProps {
  state: GradesState;
  lesson: { id: string; title: string };
  /** What comes of its weight. */
  share: string;
}

function CategoryOf({ state, lesson: { id, title } }: Omit<LessonProps, 'share'>): JSX.Element {
  const { draft, edit, saving } = state;
  return (
    <Place>
      <Select
        aria-label={`Category of ${title}`}
        placeholder="Category"
        options={draft.categories.map(({ id: value, name }, index) => ({
          value,
          label: name.trim() || `Category ${index + 1}`,
        }))}
        value={draft.places[id] ?? null}
        disabled={saving}
        onChange={(place) => edit({ places: { ...draft.places, [id]: place } })}
      />
    </Place>
  );
}

function Lesson({ state, lesson, share }: LessonProps): JSX.Element {
  const { draft, edit, saving } = state;
  const { id, title } = lesson;
  const wrong = weightOf(draft.weights[id]) === null;
  return (
    <li>
      <div>
        <Title>{title}</Title>
        <Share id={`${id}-share`} role={wrong ? 'alert' : undefined}>
          {wrong ? NOT_A_WEIGHT : share}
        </Share>
      </div>
      {draft.categories.length > 0 ? <CategoryOf state={state} lesson={lesson} /> : null}
      <Field>
        <TextField
          aria-label={`Weight of ${title}`}
          aria-describedby={`${id}-share`}
          aria-invalid={wrong || undefined}
          inputMode="numeric"
          maxLength={3}
          placeholder="1"
          disabled={saving}
          value={draft.weights[id] ?? ''}
          onChange={({ target }) => edit({ weights: { ...draft.weights, [id]: target.value } })}
        />
      </Field>
    </li>
  );
}

/** What each lesson counts, with the share of the grade that comes of it. */
export function LessonWeights({ state }: { state: GradesState }): JSX.Element {
  const { saved, draft } = state;
  const lessons = lessonsOf(draft, saved);
  const shares = shareTexts(lessons, categoriesOf(draft));
  return (
    <List data-grouped={draft.categories.length > 0 || undefined}>
      {lessons.map((lesson, index) => (
        <Lesson key={lesson.id} state={state} lesson={lesson} share={shares[index] ?? ''} />
      ))}
    </List>
  );
}
