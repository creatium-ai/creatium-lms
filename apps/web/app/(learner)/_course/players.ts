import { createElement, useState, type ComponentType, type JSX } from 'react';
import type { MyItem } from '../../_api/my-outline';
import type { MyCourseKind } from '../../_api/my-course';
import type { AuthPaths } from '../../admin/_ui/StateActions';
import { AssignmentPlayer } from '../_assignment/AssignmentPlayer';
import { CollectionPlayer } from '../_collection/CollectionPlayer';
import { CoachPlayer, RoleplayPlayer } from '../_practice/PracticePlayer';
import { QuestionsPlayer } from '../_questions/QuestionsPlayer';
import { SessionPlayer } from '../_session/SessionPlayer';
import { FilePlayer } from './FilePlayer';
import { LinkedPlayer } from './LinkedPlayer';
import { PackedPage } from './PackedPage';
import { NoPlayerYet } from './NoPlayerYet';
import { PackagePlayer } from './PackagePlayer';
import { PagePlayer } from './PagePlayer';
import { PollPlayer } from '../_poll/PollPlayer';
import type { LivePlayable } from './use-course';
import { VideoPlayer } from './VideoPlayer';

export interface PlayerProps {
  live: LivePlayable;
  paths: AuthPaths;
  hasPage?: boolean;
}

/** The player of each kind of course. A new kind adds its player here and nowhere else. */
export const PLAYERS: Readonly<Record<MyCourseKind, ComponentType<PlayerProps>>> = {
  link: LinkedPlayer,
  page: PagePlayer,
  file: FilePlayer,
  session: SessionPlayer,
  questions: QuestionsPlayer,
  collection: CollectionPlayer,
  poll: PollPlayer,
  assignment: AssignmentPlayer,
  video: VideoPlayer,
  coach: CoachPlayer,
  roleplay: RoleplayPlayer,
  lti: PackagePlayer,
  scorm: PackagePlayer,
  cmi5: PackagePlayer,
  other: NoPlayerYet,
};

/** A package with words around it is read as a page, and plays in it. */
export const playerOf = ({ kind, hasPage }: Pick<MyItem, 'kind' | 'hasPage'>) =>
  hasPage ? PackedPage : PLAYERS[kind];

/** Keep the player that opened this lesson while new versions of its outline arrive. */
export function OpenedPlayer({ item, ...props }: PlayerProps & { item: MyItem }): JSX.Element {
  const [Player] = useState(() => playerOf(item));
  return createElement(Player, { ...props, hasPage: item.hasPage === true });
}
