import * as schema from '../schema.js';
import { columns, type MovedTable } from './types.js';

/** Who is given courses, and by what. They come after the courses they name. */
export const COURSE_PEOPLE_TABLES: readonly MovedTable[] = [
  {
    table: schema.enrolments,
    moves: columns(
      `id user_id course_id organisation_id completed_at completed_reason completed_day
       completed_by removed_at by_hand due_at ends_at created_at`,
    ),
  },
  {
    table: schema.courseGroups,
    moves: columns('id organisation_id course_id name created_at'),
  },
  {
    table: schema.courseGroupMembers,
    moves: columns('group_id course_id user_id organisation_id created_at'),
  },
  {
    table: schema.courseGroupSets,
    moves: columns('id organisation_id course_id name created_at'),
  },
  {
    table: schema.courseGroupSetGroups,
    moves: columns('set_id group_id course_id organisation_id'),
  },
  {
    table: schema.courseRequests,
    moves: columns('id organisation_id course_id user_id created_at waiting_since'),
    // Who answers is chosen again after a move, and the notices start again with it.
    leaves: columns('told_manager_id'),
  },
  { table: schema.activeCourses, moves: columns('user_id organisation_id course_id updated_at') },
  {
    table: schema.categoryRules,
    moves: columns(
      `id organisation_id category kind group_id org_unit_id include_descendants due_at due_days
       created_at`,
    ),
  },
  {
    table: schema.enrolmentRules,
    moves: columns(
      `id organisation_id course_id kind group_id org_unit_id after_course_id include_descendants
       on_enrolled category_rule_id due_at due_days created_at`,
    ),
  },
  {
    table: schema.enrolmentRuleCoverage,
    moves: columns('rule_id user_id organisation_id since ended_at'),
  },
  {
    table: schema.learningPaths,
    moves: columns('id organisation_id title description created_at updated_at'),
  },
  {
    table: schema.learningPathCourses,
    moves: columns('path_id course_id organisation_id position'),
  },
  {
    table: schema.learningPathAssignments,
    moves: columns(
      `id organisation_id path_id kind user_id group_id org_unit_id include_descendants due_at
       due_days created_at`,
    ),
  },
  {
    table: schema.learningPathCoverage,
    moves: columns('assignment_id user_id organisation_id since ended_at'),
  },
  {
    table: schema.learningPathLearners,
    moves: columns('id organisation_id path_id user_id assigned_at due_at removed_at'),
  },
];
