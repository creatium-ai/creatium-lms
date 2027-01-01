'use client';

import { styled } from '@mui/material/styles';
import { Button, PlusIcon, Select } from '@open-lms/maker-ui';
import { useContext, type JSX } from 'react';
import { Hint, Length, Legend } from '../_form/styles';
import { MATCHES } from './conditions';
import {
  isPeopleFull,
  PEOPLE_COPY as C,
  withPeopleRow,
  wrongWho,
  type PeopleRow,
  type PeopleValues,
} from './people';
import { PartsContext } from './parts';
import { PeopleCondition } from './PeopleCondition';
import { usePeopleChoices, type PeopleView } from './usePeopleChoices';

const Start = styled('div')({ justifySelf: 'start' });

/** Why there is nothing to choose, or what it means for everyone else. */
function About({ view, onRetry }: { view: PeopleView; onRetry: () => void }): JSX.Element | null {
  if (view === 'lost') {
    return (
      <div role="alert">
        <Hint>{C.lost}</Hint>
        <Button variant="tertiary" onClick={onRetry}>
          {C.again}
        </Button>
      </div>
    );
  }
  const hasMore = view !== 'loading' && view.hasMore === true;
  const isEmpty = view !== 'loading' && view.groups.length + view.fields.length === 0;
  return (
    <>
      {hasMore ? <Hint>{C.more}</Hint> : null}
      <Hint>{isEmpty ? C.none : C.others}</Hint>
    </>
  );
}

export interface PeopleFieldsProps {
  values: PeopleValues;
  /** They were tried to be saved, so what is wrong is said. */
  isChecked: boolean;
  /** The id of the first field that is wrong. */
  wrongId?: string;
  onChange: (values: PeopleValues) => void;
}

const Match = ({ values, onChange }: PeopleFieldsProps): JSX.Element => (
  <Select
    aria-label={C.match}
    options={MATCHES}
    value={values.match}
    onChange={(match) => onChange({ ...values, match: match as PeopleValues['match'] })}
  />
);

/** For whom a lesson or a module opens. Everyone in the course, until something is added. */
export function PeopleFields(props: PeopleFieldsProps): JSX.Element {
  const { values, isChecked, wrongId, onChange } = props;
  const { rows, match, locked } = values;
  const { view, retry } = usePeopleChoices(rows.length > 0);
  const { restIsForSome = false } = useContext(PartsContext);
  if (locked) {
    return <Hint>{C.locked}</Hint>;
  }
  const first = rows.find(wrongWho);
  const change = (row: PeopleRow, next: PeopleRow | null) =>
    onChange({ match, rows: rows.flatMap((one) => (one !== row ? [one] : (next ?? []))) });
  return (
    <Length>
      {rows.length > 0 ? <Legend>{C.legend}</Legend> : null}
      {rows.length > 1 ? <Match {...props} /> : null}
      {rows.map((row, at) => (
        <PeopleCondition
          key={row.key}
          {...{ row, view, isChecked }}
          place={at + 1}
          id={row === first ? wrongId : undefined}
          onChange={(next) => change(row, next)}
        />
      ))}
      {rows.length > 0 ? <About view={view} onRetry={retry} /> : null}
      {rows.length > 0 && restIsForSome ? <Hint role="status">{C.leftOut}</Hint> : null}
      <Start>
        <Button
          variant="tertiary"
          startIcon={<PlusIcon />}
          disabled={isPeopleFull(values)}
          onClick={() => onChange(withPeopleRow(values))}
        >
          {rows.length > 0 ? C.addMore : C.add}
        </Button>
      </Start>
    </Length>
  );
}
