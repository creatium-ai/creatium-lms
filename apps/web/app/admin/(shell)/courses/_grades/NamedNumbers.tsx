import { styled } from '@mui/material/styles';
import { MAX_GRADE_NAME } from '@open-lms/contracts';
import { Button, IconButton, PlusIcon, TextField, TrashIcon } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { newId } from '../../../../_ui/new-id';
import type { NamedNumber } from './policy';

const NUMBER = 96;

const Part = styled('fieldset')(({ theme }) => ({
  display: 'grid',
  gap: theme.maker.space.md,
  minWidth: 0,
  margin: 0,
  padding: 0,
  border: 0,
  '& > legend': { ...theme.typography.label, padding: 0, marginBottom: theme.maker.space.xs },
  '& > button': { justifySelf: 'start' },
}));
const Row = styled('div')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: `minmax(0, 1fr) ${NUMBER}px auto`,
  alignItems: 'center',
  gap: theme.maker.space.sm,
}));

export interface NamedNumbersProps {
  title: string;
  hint: string;
  /** What one is called, as in "Category 1". */
  one: string;
  /** What its number is, as in "Weight of category 1". */
  number: string;
  /** Examples for an empty name and number. */
  placeholders: { name: string; number: string };
  /** The number a new one starts with. */
  start: string;
  most: number;
  /** Why they cannot be saved like this. */
  problem: string | null;
  rows: readonly NamedNumber[];
  disabled: boolean;
  onChange: (rows: readonly NamedNumber[]) => void;
}

interface NumberRowProps {
  /** Says what each part of it is called, as in "Category 1". */
  names: Pick<NamedNumbersProps, 'one' | 'number' | 'placeholders'>;
  /** Its place in the list, from 1. */
  place: number;
  row: NamedNumber;
  onEdit: (row: NamedNumber) => void;
  onRemove: () => void;
}

function NumberRow({ names, place, row, onEdit, onRemove }: NumberRowProps): JSX.Element {
  const { one, number, placeholders } = names;
  const called = `${one.toLowerCase()} ${place}`;
  return (
    <Row>
      <TextField
        aria-label={`${one} ${place}`}
        placeholder={placeholders.name}
        maxLength={MAX_GRADE_NAME}
        value={row.name}
        onChange={({ target }) => onEdit({ ...row, name: target.value })}
      />
      <TextField
        aria-label={`${number} ${called}`}
        placeholder={placeholders.number}
        inputMode="numeric"
        maxLength={3}
        value={row.number}
        onChange={({ target }) => onEdit({ ...row, number: target.value })}
      />
      <IconButton size="md" aria-label={`Remove ${called}`} onClick={onRemove}>
        <TrashIcon />
      </IconButton>
    </Row>
  );
}

/** A short list of names, each with a number beside it, to add to and take from. */
export function NamedNumbers(props: NamedNumbersProps): JSX.Element {
  const { title, hint, start, most, problem, rows, disabled, onChange } = props;
  return (
    <Part disabled={disabled}>
      <legend>{title}</legend>
      <p>{hint}</p>
      {rows.map((row, index) => (
        <NumberRow
          key={row.id}
          names={props}
          place={index + 1}
          row={row}
          onEdit={(next) => onChange(rows.map((other) => (other.id === next.id ? next : other)))}
          onRemove={() => onChange(rows.filter(({ id }) => id !== row.id))}
        />
      ))}
      {problem === null ? null : <p role="alert">{problem}</p>}
      {rows.length < most ? (
        <Button
          type="button"
          variant="secondary"
          startIcon={<PlusIcon />}
          onClick={() => onChange([...rows, { id: newId(), name: '', number: start }])}
        >
          {`Add ${props.one.toLowerCase()}`}
        </Button>
      ) : null}
    </Part>
  );
}
