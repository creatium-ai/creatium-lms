'use client';

import { MAX_ANSWER_LENGTH } from '@open-lms/contracts';
import { styled } from '@mui/material/styles';
import { CloseIcon, IconButton, SearchSelect, TextField } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { isField, PEOPLE_COPY as C, wrongWho, type PeopleChoices, type PeopleRow } from './people';
import type { PeopleView } from './usePeopleChoices';

const Row = styled('div')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr) auto',
  alignItems: 'start',
  gap: theme.maker.space.xs,
  '&[data-field]': {
    gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr) auto',
    [theme.breakpoints.down('sm')]: { gridTemplateColumns: 'minmax(0, 1fr) auto' },
  },
}));

/** Under the field on a phone, where the two do not fit side by side. */
const Answer = styled('div')(({ theme }) => ({
  minWidth: 0,
  [theme.breakpoints.down('sm')]: { gridArea: '2 / 1' },
}));

const listed = (view: PeopleView): PeopleChoices =>
  typeof view === 'string' ? { groups: [], fields: [] } : view;

interface Option {
  value: string;
  label: string;
}

/** What can be chosen, and what was chosen before and is not in the list. */
const withChosen = (options: Option[], value: string, name: string | null): Option[] =>
  value === '' || options.some((one) => one.value === value)
    ? options
    : [...options, { value, label: name ?? C.removed }];

const optionsOf = ({ groups, fields }: PeopleChoices): Option[] => [
  ...groups.map(({ id, name }) => ({ value: `group:${id}`, label: name })),
  ...fields.map(({ id, name }) => ({ value: `field:${id}`, label: name })),
];

export interface PeopleConditionProps {
  row: PeopleRow;
  view: PeopleView;
  /** Its number, from 1. */
  place: number;
  /** Given to the field to go to when it is the first that is wrong. */
  id?: string;
  isChecked: boolean;
  onChange: (row: PeopleRow | null) => void;
}

function Who({ row, view, place, id, isChecked, onChange }: PeopleConditionProps): JSX.Element {
  const options = optionsOf(listed(view));
  const isGone = row.who !== '' && row.name === null;
  const choose = (who: string) => {
    const name = options.find(({ value }) => value === who)?.label ?? null;
    onChange({ ...row, who, name, is: '', answer: null });
  };
  return (
    <SearchSelect
      id={id}
      aria-label={`${C.who} ${place}`}
      placeholder={C.choose}
      options={withChosen(options, row.who, row.name)}
      value={row.who || null}
      error={isChecked && row.who === '' ? wrongWho(row) : undefined}
      hint={isGone ? C.gone : undefined}
      onChange={choose}
    />
  );
}

/** What the field has to be: one of its choices, or the same text. */
function Is({ row, view, place, id, isChecked, onChange }: PeopleConditionProps): JSX.Element {
  const field = listed(view).fields.find((one) => `field:${one.id}` === row.who);
  const shared = {
    ...{ id, 'aria-label': `${C.answer} ${place}` },
    error: isChecked ? wrongWho(row) : undefined,
  };
  // A list, also while its choices are not here: its answer is an id, which nobody can read.
  const isList = field ? field.options !== undefined : row.is !== (row.answer ?? '');
  if (!isList) {
    return (
      <TextField
        {...shared}
        placeholder={C.answerExample}
        autoComplete="off"
        maxLength={MAX_ANSWER_LENGTH}
        value={row.is}
        onChange={({ target: { value } }) => onChange({ ...row, is: value, answer: value })}
      />
    );
  }
  const options = (field?.options ?? []).map(({ id: value, name: label }) => ({ value, label }));
  return (
    <SearchSelect
      {...shared}
      placeholder={C.choose}
      options={withChosen(options, row.is, row.answer)}
      value={row.is || null}
      hint={row.is !== '' && row.answer === null ? C.gone : undefined}
      onChange={(is) => {
        const answer = options.find(({ value }) => value === is)?.label ?? null;
        onChange({ ...row, is, answer });
      }}
    />
  );
}

/** A group, or a field and what it has to be. */
export function PeopleCondition({ id, ...props }: PeopleConditionProps): JSX.Element {
  const { row, place, onChange } = props;
  const hasAnswer = isField(row);
  return (
    <Row data-field={hasAnswer || undefined}>
      <Who {...props} id={hasAnswer ? undefined : id} />
      {hasAnswer ? (
        <Answer>
          <Is {...props} id={id} />
        </Answer>
      ) : null}
      <IconButton
        size="md"
        variant="ghost"
        aria-label={C.remove(place)}
        onClick={() => onChange(null)}
      >
        <CloseIcon />
      </IconButton>
    </Row>
  );
}
