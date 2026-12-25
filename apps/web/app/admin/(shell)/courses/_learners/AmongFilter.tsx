import { RemoteSearchSelect } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import type { Among, ChosenAmong } from './learner-filter';
import { AMONG_COPY as C, amongLabel } from './learners-copy';
import * as S from './styles';
import { useAmongPages } from './useAmongPages';

export interface AmongFilterProps {
  chosen: ChosenAmong | null;
  /** False for who may see teams alone, such as a manager of some teams. */
  groups: boolean;
  onChoose: (among: Among | null) => void;
}

/** Whose people the list shows: those of one team or group, found by part of its name. */
export function AmongFilter({ chosen, groups, onChoose }: AmongFilterProps): JSX.Element {
  const pages = useAmongPages(chosen, groups);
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
