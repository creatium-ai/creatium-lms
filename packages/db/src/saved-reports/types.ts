import { type LearnerStatus } from '../courses/learner-status.js';
import { type UnitScope } from '../unit-scope.js';

/** What somebody chose for a report. Each null is everyone the reader may see, or every course. */
export interface ReportSettings {
  name: string;
  status: LearnerStatus;
  unitId: string | null;
  groupId: string | null;
  courseId: string | null;
  fields: string[];
  shared: boolean;
}

/** Who asks, and whose progress they may read. */
export interface ReportReader {
  userId: string;
  scope: UnitScope;
  /** Whether they may see groups. Who manages some teams only may not. */
  groups: boolean;
  /** Whether they may delete what others share. */
  manages: boolean;
}

/** How often somebody gets a report by email. */
export type ReportEvery = 'week' | 'month';

export interface SavedReportRow extends ReportSettings {
  id: string;
  revision: number;
  updatedAt: Date;
  mine: boolean;
  canDelete: boolean;
  ownerName: string | null;
  /** Null without one, and when it is gone or the reader may not see it. */
  unitName: string | null;
  groupName: string | null;
  courseTitle: string | null;
  /** How often the reader gets it by email. Null: not at all. */
  emailEvery: ReportEvery | null;
  /** Whether those emails count the roles that need a one-time code. Null without emails. */
  emailCodeRoles: boolean | null;
}

/**
 * `changed`: it was changed since its sender looked. `no_such_choice`: the team, group or course is
 * gone, or the person may not see it.
 */
export type ReportRefusal =
  | 'not_allowed'
  | 'not_found'
  | 'not_yours'
  | 'no_such_choice'
  | 'too_many'
  | 'too_many_shared'
  | 'too_many_emails'
  | 'made_otherwise'
  | 'changed'
  | 'busy';

export interface ReportRefused {
  ok: false;
  refused: ReportRefusal;
}
export type ReportOutcome = { ok: true; report: SavedReportRow } | ReportRefused;
