import { styled } from '@mui/material/styles';
import { TextField } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { shareTexts } from '../../../../_grades/words';
import { weightOf } from './policy';
import type { GradesState } from './use-grades';

const FIELD = 96;

const List = styled('ul')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.md,
  margin: 0,
  padding: 0,
  listStyle: 'none',
  '& > li': { display: 'flex', alignItems: 'center', gap: theme.maker.space.md },
  '& > li > div:first-of-type': { flex: 1, minWidth: 0, overflowWrap: 'anywhere' },
}));
const Title = styled('span')(({ theme }) => ({ ...theme.typography.label, display: 'block' }));
const Share = styled('span')(({ theme }) => ({
  ...theme.typography.bodySm,
  color: theme.maker.text.secondary,
  fontVariantNumeric: 'tabular-nums',
}));
const Field = styled('div')({ flex: 'none', width: FIELD });

const NOT_A_WEIGHT = 'Use a whole number from 0 to 100.';

/** What each lesson counts, with the share of the grade that comes of it. */
export function LessonWeights({ state }: { state: GradesState }): JSX.Element {
  const { saved, draft, edit, saving } = state;
  const typed = saved.lessons.map(({ id }) => weightOf(draft.weights[id]));
  const shares = shareTexts(typed.map((weight) => weight ?? 0));
  return (
    <List>
      {saved.lessons.map(({ id, title }, index) => {
        const wrong = typed[index] === null;
        return (
          <li key={id}>
            <div>
              <Title>{title}</Title>
              <Share id={`${id}-share`} role={wrong ? 'alert' : undefined}>
                {wrong ? NOT_A_WEIGHT : shares[index]}
              </Share>
            </div>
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
                onChange={({ target }) =>
                  edit({ weights: { ...draft.weights, [id]: target.value } })
                }
              />
            </Field>
          </li>
        );
      })}
    </List>
  );
}
