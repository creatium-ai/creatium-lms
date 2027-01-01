import { type SeesPeople } from '../people-rules/names.js';
import { type PeopleRefusal } from '../people-rules/refusal.js';
import { type ItemAt, type SentModule } from './library.js';
import { type ModuleCounts } from './plan.js';
import { type ReadModules } from './read.js';
import { type MayOpenAt } from './tools.js';
import { type NamedItem } from './values.js';

export interface SavedModules {
  courseId: string;
  /** The one the author started from. */
  revision: number;
  modules: SentModule[];
  /** Whether the author saw a published course. Left out: not known, so nothing is refused. */
  wasPublished?: boolean;
  /** The addresses this install opens a tool at. Left out: only https. */
  mayOpenAt?: MayOpenAt;
  /** What the author may read about people. Left out: nothing. */
  sees?: SeesPeople;
}

/**
 * `modules_changed`: someone saved after the author read them. `published_meanwhile`: the author
 * saw a draft, and learners would get this at once. `started`: the course was never divided, and
 * now cannot be. `not_an_item`: it plays something that is not an item yet. `unknown`: an id is not
 * one of this course's. `no_such_skill`: a selected skill is unavailable. `no_such_page`: a page
 * is not the company's. `no_such_question`: a chosen question is not in the company's bank, or a
 * category has none to ask. `poll_answered`: people answered this poll, so its answers and its names
 * stay. `reviews_begun`: learners review each other's work for this assignment already, so how they
 * do that stays. `shown_lesson`: it is published, and learners would see none of its lessons.
 * `no_such_group_set`: a chosen set of groups is not one of this course.
 * `waits_in_circle`: a lesson or a module would only open after itself.
 * `no_package`: an item was sent as a package and none was uploaded to it.
 */
export type SaveRefusal =
  | 'not_found'
  | 'modules_changed'
  | 'published_meanwhile'
  | 'started'
  | 'not_an_item'
  | 'unknown'
  | 'kind_in_use'
  | 'poll_answered'
  | 'reviews_begun'
  | 'not_launchable'
  | 'required_lesson'
  | 'shown_lesson'
  | 'waits_in_circle'
  | 'no_such_skill'
  | 'no_such_page'
  | 'no_such_question'
  | 'no_such_group_set'
  | 'ordered_package_already_in_course'
  | 'no_package'
  | PeopleRefusal;

/**
 * `counts` is null when the list was the same as before, so nothing was written. `finished` is how
 * many people the new list finished, left out when nobody. `no_such_tool`: the tool of that item is
 * not registered, or was removed. `tool_not_openable`: that item would open it at an address that
 * `mayOpenAt` refuses.
 */
export type SaveModulesResult =
  | { status: 'saved'; course: ReadModules; counts: ModuleCounts | null; finished?: number }
  | { status: 'not_openable'; item: NamedItem }
  /** `no_file`: this item was sent to keep an uploaded video, and has none. */
  | { status: 'not_offered' | 'no_file' | 'no_such_tool' | 'tool_not_openable'; at: ItemAt }
  /** The uploaded file is not the company's, or nothing named it for a day and it is gone. */
  | { status: 'no_such_file'; fileId: string }
  /** The file is for the place of a page that was written on after the file was uploaded. */
  | { status: 'item_changed'; at: ItemAt }
  | { status: SaveRefusal };
