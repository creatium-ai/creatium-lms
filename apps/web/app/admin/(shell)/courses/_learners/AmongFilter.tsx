import { RemoteSearchSelect } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import type { Among, ChosenAmong } from './learner-filter';
import { AMONG_COPY as C, amongLabel } from './learners-copy';
import * as S from './styles';
import { useAmongPages } from './useAmongPages';

/**
 * How often the same choice got another name. The select keeps the name it was chosen by, so it
 * starts afresh for the new one.
 */
function useRenames(chosen: ChosenAmong | null): number {
  const { id, name } = chosen ?? {};
  const [seen, setSeen] = useState({ id, name, renames: 0 });
  if (seen.id !== id || seen.name !== name) {
    setSeen({ id, name, renames: seen.renames + (seen.id === id ? 1 : 0) });
  }
  return seen.renames;
}

export interface AmongFilterProps {
  /** Lists the groups of this course too. Left out where people of any course are shown. */
  courseId?: string;
  chosen: ChosenAmong | null;
  /** False for who may see teams alone, such as a manager of some teams. */
  groups: boolean;
  onChoose: (among: Among | null) => void;
}

/** Whose people the list shows: those of one team or group, found by part of its name. */
export function AmongFilter({ courseId, chosen, groups, onChoose }: AmongFilterProps): JSX.Element {
  const pages = useAmongPages(chosen, groups, courseId);
  const renames = useRenames(chosen);
  const words = groups ? C.both : C.teams;
  const choose = (value: string): void => {
    const among = pages.among(value);
    if (among !== undefined) {
      onChoose(among);
    }
  };
  return (
    <S.Among>
      <RemoteSearchSelect
        key={renames}
        // As tall as the buttons beside it.
        size="sm"
        aria-label={words.field}
        placeholder={words.all}
        searchLabel={words.search}
        value={chosen?.id ?? null}
        valueLabel={chosen ? amongLabel(chosen) : undefined}
        active={chosen !== null}
        loadPage={pages.loadPage}
        errorText={() => words.failed}
        onChange={choose}
      />
    </S.Among>
  );
}
