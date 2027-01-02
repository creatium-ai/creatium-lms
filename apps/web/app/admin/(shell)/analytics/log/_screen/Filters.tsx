'use client';

import {
  RemoteSearchSelect,
  Select,
  type RemotePage,
  type RemotePageRequest,
} from '@open-lms/maker-ui';
import { useRef, type JSX } from 'react';
import { ActionLink } from '../../../../_ui/parts';
import { useCursorPages } from '../../../people/_pick/useCursorPages';
import { PartyFilter } from '../../../settings/audit-log/_screen/PartyFilter';
import * as S from '../../../settings/audit-log/_screen/styles';
import { TimeFilter } from '../../../settings/audit-log/_screen/TimeFilter';
import { clearHref, hasFilters, type LogFilters, type LogState } from '../_state/address';
import type { LogNames } from '../_state/load';
import * as C from './copy';
import { findReportCourses } from './courses-action';

const ALL = 'all';

export interface FiltersProps {
  state: LogState;
  names: LogNames;
  onChange: (change: LogFilters) => void;
  /** The link goes away with its answer. Move focus to the results. */
  onClear: () => void;
}

type OneFilterProps = Omit<FiltersProps, 'onClear'>;

function CourseFilter({ state, names, onChange }: OneFilterProps): JSX.Element {
  const titles = useRef(new Map<string, string>());
  const pages = useCursorPages(
    findReportCourses,
    ({ id, title }) => ({ value: id, label: title }),
    (courses) => courses.forEach(({ id, title }) => titles.current.set(id, title)),
  );
  const loadPage = async (request: RemotePageRequest): Promise<RemotePage> => {
    const found = await pages(request);
    const first = request.page === 1 && request.query.trim() === '';
    const all = first ? [{ value: ALL, label: C.ALL_COURSES }] : [];
    return { ...found, options: [...all, ...found.options] };
  };
  const { course } = state;
  const title = course && (names.course ?? titles.current.get(course) ?? C.SOME_COURSE);
  return (
    <RemoteSearchSelect
      label={C.COURSE_LABEL}
      searchLabel={C.FIND_COURSE}
      size="xs"
      value={course ?? ALL}
      prefix={course === null ? undefined : C.COURSE_LABEL}
      valueLabel={title ?? C.ALL_COURSES}
      active={course !== null}
      loadPage={loadPage}
      errorText={() => C.COURSES_FAILED}
      onChange={(picked) => onChange({ course: picked === ALL ? null : picked })}
    />
  );
}

const KINDS = [{ value: ALL, label: C.ALL_KINDS }, ...C.KIND_OPTIONS];

function KindFilter({ state, onChange }: Omit<OneFilterProps, 'names'>): JSX.Element {
  const kindOf = (value: string) =>
    C.KIND_OPTIONS.find((option) => option.value === value)?.value ?? null;
  return (
    <Select
      label={C.KIND_LABEL}
      size="xs"
      options={KINDS}
      value={state.kind ?? ALL}
      active={state.kind !== null}
      onChange={(value) => onChange({ kind: kindOf(value) })}
    />
  );
}

/** What to narrow the log by. Every choice is kept in the address, so a view can be shared. */
export function Filters({ state, names, onChange, onClear }: FiltersProps): JSX.Element {
  return (
    <S.Filters>
      <PartyFilter
        label={C.PERSON_LABEL}
        anyone={C.ALL_PEOPLE}
        prefix={C.PERSON_LABEL}
        value={state.person}
        name={names.person}
        onChange={(person) => onChange({ person })}
      />
      <CourseFilter state={state} names={names} onChange={onChange} />
      <KindFilter state={state} onChange={onChange} />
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
