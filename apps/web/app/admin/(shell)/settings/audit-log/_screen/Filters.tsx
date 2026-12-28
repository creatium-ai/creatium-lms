'use client';

import { Button, CloseIcon, DateRangePicker, lastDays, Select } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { ActionLink } from '../../../../_ui/parts';
import { GROUP_KEYS, GROUP_LABELS } from '../_copy/actions';
import * as C from '../_copy/screen';
import { clearHref, hasFilters, type AuditState } from '../_state/address';
import { toDays, toTimes } from '../_state/dates';
import type { FilterNames } from '../_state/load';
import { PartyFilter } from './PartyFilter';
import * as S from './styles';
import { useIsClient } from '../../../../../_ui/useIsClient';

const ALL = 'all';
const WEEK = 7;
const MONTH = 30;
const ACTION_OPTIONS = [
  { value: ALL, label: C.ALL_ACTIONS },
  ...GROUP_KEYS.map((key) => ({ value: key, label: GROUP_LABELS[key] })),
];
const PRESETS = [
  lastDays('1', C.TODAY, 1),
  lastDays('7', 'Last 7 days', WEEK),
  lastDays('30', 'Last 30 days', MONTH),
];

export type FilterChange = Partial<Omit<AuditState, 'after'>>;
export interface FiltersProps {
  state: AuditState;
  names: FilterNames;
  onChange: (change: FilterChange) => void;
  /** The control being cleared will disappear. Move focus to the results. */
  onClear: () => void;
}

type OneFilterProps = Omit<FiltersProps, 'names' | 'onClear'>;

function ActionFilter({ state, onChange }: OneFilterProps): JSX.Element {
  return (
    <Select
      label={C.ACTIONS_LABEL}
      size="xs"
      options={ACTION_OPTIONS}
      value={state.group ?? ALL}
      active={state.group !== null}
      onChange={(value) => onChange({ group: GROUP_KEYS.find((key) => key === value) ?? null })}
    />
  );
}

function TimeFilter({ state, onChange }: OneFilterProps): JSX.Element {
  // Which days a range covers depends on the reader's clock, which the server does not know.
  const isClient = useIsClient();
  return (
    <DateRangePicker
      label={C.TIME_LABEL}
      presets={PRESETS}
      allowAnyDate
      value={isClient ? toDays(state.from, state.to) : null}
      onChange={(days) => onChange(toTimes(days))}
      onClear={() => onChange({ from: null, to: null })}
    />
  );
}

function SubjectFilter({ state, names, onChange, onClear }: FiltersProps): JSX.Element {
  return state.course === null ? (
    <PartyFilter
      label={C.ABOUT_LABEL}
      anyone={C.TO_ANYONE}
      prefix={C.MADE_TO}
      value={state.about}
      name={names.about}
      onChange={(about) => onChange({ about })}
    />
  ) : (
    <Button
      variant="secondary"
      size="sm"
      endIcon={<CloseIcon />}
      aria-label={
        names.course ? `Remove course filter for ${names.course}` : 'Remove course filter'
      }
      title={names.course ?? undefined}
      onClick={() => {
        onClear();
        onChange({ course: null });
      }}
    >
      {names.course ? `Course \u00b7 ${names.course}` : 'Selected course'}
    </Button>
  );
}

/** What to narrow the log by. Every choice is kept in the address, so a view can be shared. */
export function Filters(props: FiltersProps): JSX.Element {
  const { state, names, onChange, onClear } = props;
  return (
    <S.Filters>
      <ActionFilter state={state} onChange={onChange} />
      <PartyFilter
        label={C.WHO_LABEL}
        anyone={C.ALL_PEOPLE}
        prefix={C.MADE_BY}
        value={state.who}
        name={names.who}
        withDirectory
        onChange={(who) => onChange({ who })}
      />
      <SubjectFilter {...props} />
      <TimeFilter state={state} onChange={onChange} />
      {hasFilters(state) ? (
        <S.Clear>
          <ActionLink href={clearHref(state)} onClick={onClear}>
            {C.CLEAR}
          </ActionLink>
        </S.Clear>
      ) : null}
    </S.Filters>
  );
}
