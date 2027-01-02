'use client';

import { Notice, RemoteSearchSelect, SegmentedTabs } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import type { ListNavigation } from '../../../_list/navigation';
import { periodOf, type AnalyticsState, withTeam } from './address';
import * as C from './copy';
import { ExportMenu } from './ExportMenu';
import type { TeamPick } from './load';
import { usePeopleFile } from './usePeopleFile';
import { EVERY_TEAM, useTeamPages } from './useTeamPages';
import * as S from './controls-styles';

export interface ControlsProps {
  state: AnalyticsState;
  team: TeamPick | null;
  /** False where there is no team to choose. */
  teams: boolean;
  /** Whose learning this is: everyone's, or that of the teams this person manages. */
  everyone: boolean;
  go: ListNavigation<AnalyticsState>['go'];
  onTotalsSubmit: () => void;
}

export interface TeamFilterProps {
  team: TeamPick | null;
  /** Null: every team. */
  onTeam: (team: string | null) => void;
}

/** Another team. A search among the teams was for another place, so it is dropped. */
export const toTeam =
  (go: ControlsProps['go']): TeamFilterProps['onTeam'] =>
  (team) =>
    go((asked) => withTeam(asked, team), 'push');

/** Which team is counted. */
export function TeamFilter({ team, onTeam }: TeamFilterProps): JSX.Element {
  const loadPage = useTeamPages();
  const choose = (value: string): void => onTeam(value === EVERY_TEAM ? null : value);
  return (
    <S.TeamField data-part="team">
      <RemoteSearchSelect
        aria-label={C.TEAM}
        placeholder={C.EVERY_TEAM}
        searchLabel={C.TEAM_SEARCH}
        value={team?.id ?? null}
        valueLabel={team?.name}
        active={team !== null}
        loadPage={loadPage}
        errorText={() => C.TEAMS_FAILED}
        onChange={choose}
      />
    </S.TeamField>
  );
}

/** What the page counts, and the ways to take it along. */
export function Controls({
  state,
  team,
  teams,
  everyone,
  go,
  onTotalsSubmit,
}: ControlsProps): JSX.Element {
  const people = usePeopleFile(team, everyone);
  return (
    <>
      <S.Controls>
        <div data-part="period">
          <SegmentedTabs
            aria-label={C.PERIOD}
            activation="manual"
            items={C.PERIODS}
            value={state.days}
            onChange={(value) => go((asked) => ({ ...asked, days: periodOf(value) }), 'push')}
          />
        </div>
        {teams ? <TeamFilter team={team} onTeam={toTeam(go)} /> : null}
        <S.ExportField>
          <ExportMenu
            counted={{ days: state.days, team: state.team }}
            people={people}
            onTotalsSubmit={onTotalsSubmit}
          />
        </S.ExportField>
      </S.Controls>
      {people.problem ? (
        <Notice tone="warning" role="alert">
          {C.PEOPLE_PROBLEMS[people.problem]}
        </Notice>
      ) : null}
    </>
  );
}
