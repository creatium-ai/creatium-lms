'use client';

import { styled } from '@mui/material/styles';
import {
  Button,
  CloseIcon,
  IconButton,
  PlusIcon,
  SearchSelect,
  Select,
  TextField,
} from '@open-lms/maker-ui';
import { useContext, type JSX } from 'react';
import { Hint, Length, Legend } from '../_form/styles';
import {
  CONDITION_COPY as C,
  isFull,
  MATCHES,
  whyIdle,
  withRow,
  wrongIn,
  type ConditionRow,
  type WhenValues,
} from './conditions';
import { PartsContext, type CourseParts } from './parts';

const PERCENT_WIDTH = 96;

const Row = styled('div')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr) auto',
  alignItems: 'start',
  gap: theme.maker.space.xs,
  '&[data-scored]': { gridTemplateColumns: `minmax(0, 1fr) ${PERCENT_WIDTH}px auto` },
}));

const Start = styled('div')({ justifySelf: 'start' });

/** What can be chosen, and what was chosen before and cannot be any more. */
function optionsFor({ parts, choices }: CourseParts, what: string) {
  const options = choices.map(({ value, title, isModule }) => ({
    value,
    label: isModule ? `All of ${title}` : title,
  }));
  return what === '' || options.some(({ value }) => value === what)
    ? options
    : [...options, { value: what, label: parts.get(what)?.title ?? C.removed }];
}

interface RowProps {
  row: ConditionRow;
  /** Its number, from 1. */
  place: number;
  /** Given to the field to go to when it is the first that is wrong. */
  id?: string;
  isChecked: boolean;
  onChange: (row: ConditionRow | null) => void;
}

/** What comes first. Its name stays readable once it cannot be chosen any more. */
function What({ row, place, id, isChecked, onChange }: RowProps): JSX.Element {
  const course = useContext(PartsContext);
  const { what, percent } = row;
  return (
    <SearchSelect
      id={id}
      aria-label={`${C.what} ${place}`}
      placeholder={C.choose}
      options={optionsFor(course, what)}
      value={what || null}
      error={isChecked && what === '' ? wrongIn(row) : undefined}
      hint={what ? whyIdle(course.parts.get(what), percent !== '') : undefined}
      onChange={(next) => onChange({ ...row, what: next, percent: '' })}
    />
  );
}

/** At least so many percent. Left empty, the lesson only has to be finished. */
function Percent({ row, place, id, isChecked, onChange }: RowProps): JSX.Element {
  return (
    <TextField
      id={id}
      aria-label={`${C.percent} ${place}, %`}
      placeholder={C.anyScore}
      inputMode="numeric"
      autoComplete="off"
      maxLength={3}
      suffix="%"
      value={row.percent}
      error={isChecked ? wrongIn(row) : undefined}
      onChange={(event) => onChange({ ...row, percent: event.target.value })}
    />
  );
}

function Condition({ id, ...props }: RowProps): JSX.Element {
  const { parts } = useContext(PartsContext);
  const { row, place, onChange } = props;
  const isScored = parts.get(row.what)?.scored === true || row.percent !== '';
  const isWhat = row.what === '';
  return (
    <Row data-scored={isScored || undefined}>
      <What {...props} id={isWhat ? id : undefined} />
      {isScored ? <Percent {...props} id={isWhat ? undefined : id} /> : null}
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

export interface ConditionFieldsProps {
  values: WhenValues;
  /** They were tried to be saved, so what is wrong is said. */
  isChecked: boolean;
  /** The id of the first field that is wrong. */
  wrongId?: string;
  onChange: (values: WhenValues) => void;
}

const Match = ({ values, onChange }: ConditionFieldsProps): JSX.Element => (
  <Select
    aria-label={C.match}
    options={MATCHES}
    value={values.match}
    onChange={(match) => onChange({ ...values, match: match as WhenValues['match'] })}
  />
);

const Add = ({ values, onChange }: ConditionFieldsProps): JSX.Element => {
  const { choices } = useContext(PartsContext);
  return (
    <Start>
      <Button
        variant="tertiary"
        startIcon={<PlusIcon />}
        disabled={isFull(values.rows) || choices.length === 0}
        onClick={() => onChange(withRow(values))}
      >
        {values.rows.length > 0 ? C.addMore : C.add}
      </Button>
    </Start>
  );
};

/** What learners do first, before a lesson or a module opens. Empty until something is added. */
export function ConditionFields(props: ConditionFieldsProps): JSX.Element {
  const { values, isChecked, wrongId, onChange } = props;
  const { choices } = useContext(PartsContext);
  const { rows, match } = values;
  const first = rows.find(wrongIn);
  const change = (row: ConditionRow, next: ConditionRow | null) =>
    onChange({ match, rows: rows.flatMap((one) => (one !== row ? [one] : (next ?? []))) });
  if (rows.length === 0 && choices.length === 0) {
    return <Hint>{C.none}</Hint>;
  }
  return (
    <Length>
      {rows.length > 0 ? <Legend>{C.legend}</Legend> : null}
      {rows.length > 1 ? <Match {...props} /> : null}
      {rows.map((row, at) => (
        <Condition
          key={row.key}
          {...{ row, isChecked }}
          place={at + 1}
          id={row === first ? wrongId : undefined}
          onChange={(next) => change(row, next)}
        />
      ))}
      <Add {...props} />
    </Length>
  );
}
