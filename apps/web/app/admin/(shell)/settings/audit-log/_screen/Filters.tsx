'use client';

import { Button, CloseIcon, Select } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { ActionLink } from '../../../../_ui/parts';
import { actionName } from '../_copy/action-names';
import { ACTION_GROUPS, GROUP_KEYS, GROUP_LABELS, type ActionGroup } from '../_copy/actions';
import * as C from '../_copy/screen';
import { clearHref, hasFilters, type AuditState } from '../_state/address';
import type { FilterNames } from '../_state/load';
import { PartyFilter } from './PartyFilter';
import * as S from './styles';
import { TimeFilter } from './TimeFilter';

const ALL = 'all';
const ACTION_OPTIONS = [
  { value: ALL, label: C.ALL_ACTIONS },
  ...GROUP_KEYS.map((key) => ({ value: key, label: GROUP_LABELS[key] })),
];

/** The actions of a group, or nothing to choose when it has only one. */
function actionOptions(group: ActionGroup | null) {
  const actions = group === null ? [] : ACTION_GROUPS[group];
  const names = actions.map((action) => ({ value: action, label: actionName(action) }));
  return names.length > 1 ? names : [];
}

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
      onChange={(value) =>
        onChange({ group: GROUP_KEYS.find((key) => key === value) ?? null, action: null })
      }
    />
  );
}

/** One action of the group chosen beside it. */
function OneActionFilter({ state, onChange }: OneFilterProps): JSX.Element | null {
  const options = actionOptions(state.group);
  return options.length === 0 ? null : (
    <Select
      label={C.ONE_ACTION_LABEL}
      size="xs"
      options={[{ value: ALL, label: C.ALL_OF_THESE }, ...options]}
      value={state.action ?? ALL}
      active={state.action !== null}
      onChange={(value) =>
        onChange({ action: options.find((option) => option.value === value)?.value ?? null })
      }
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
      <OneActionFilter state={state} onChange={onChange} />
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
      <TimeFilter from={state.from} to={state.to} onChange={onChange} />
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
