'use client';

import type { LearnerStatus } from '@open-lms/contracts';
import { useFileSaver, type FileProblem } from '../../../_ui/useFileExport';
import { fileNameOf, LEARNER_STATUSES } from '../../courses/_learners/learner-filter';
import { STATUS_WORDS } from '../../courses/_learners/learners-copy';
import { peopleFileHref } from './address';
import * as C from './copy';
import type { TeamPick } from './load';

export interface PeopleFile {
  /** The team chosen, or everyone this person may see. */
  whom: string;
  busy: boolean;
  problem: FileProblem | null;
  save: (status: LearnerStatus) => void;
}

/** The people of every course as a file, for the team the page shows. */
export function usePeopleFile(team: TeamPick | null, everyone: boolean): PeopleFile {
  const { busy, failed, save } = useFileSaver();
  const whom = team?.name ?? (everyone ? C.EVERYONE : C.YOUR_TEAMS);
  const hrefOf = (status: LearnerStatus): string => peopleFileHref(status, team?.id ?? null);
  // Why there was no file for one team says nothing about another.
  const isOfThisTeam = LEARNER_STATUSES.some((status) => hrefOf(status) === failed?.href);
  return {
    whom,
    busy,
    problem: failed && isOfThisTeam ? failed.problem : null,
    save: (status) => void save(hrefOf(status), fileNameOf(`${STATUS_WORDS[status]}, ${whom}`)),
  };
}
