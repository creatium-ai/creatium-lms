// Launch, search, video previews and captions all follow the same lesson order.

/** How far the person is in a lesson, or that the author took it out or hid it. */
export type Lesson = 'new' | 'begun' | 'done' | 'removed' | 'hidden';

export const isGone = (lesson: Lesson): boolean => lesson === 'removed' || lesson === 'hidden';

export interface OrderCase {
  name: string;
  /** Left out: the switch is on. */
  inOrder?: false;
  /** The lessons of each module. */
  modules: Lesson[][];
  /** Which lessons are optional, counted the same way. Left out: none. */
  optional?: number[];
  /** Which lessons wait, counted from 0 over all modules. */
  locked: number[];
  /** One package lesson needs another, by position. */
  prerequisite?: [number, number];
}

export const ORDER_CASES: OrderCase[] = [
  {
    name: 'nothing done: all but the first wait',
    modules: [['new', 'new', 'new']],
    locked: [1, 2],
  },
  { name: 'the one before is completed', modules: [['done', 'new', 'new']], locked: [2] },
  { name: 'the one before is only begun', modules: [['begun', 'new']], locked: [1] },
  { name: 'begun behind an unfinished one', modules: [['new', 'begun', 'new']], locked: [2] },
  { name: 'completed behind an unfinished one', modules: [['new', 'done', 'new']], locked: [2] },
  { name: 'all completed', modules: [['done', 'done']], locked: [] },
  { name: 'a lesson taken out', modules: [['done', 'removed', 'new', 'new']], locked: [3] },
  { name: 'a hidden lesson', modules: [['done', 'hidden', 'new', 'new']], locked: [3] },
  { name: 'the first one is hidden', modules: [['hidden', 'new'], ['new']], locked: [2] },
  { name: 'the next module waits', modules: [['done', 'new'], ['new']], locked: [2] },
  { name: 'the module before is completed', modules: [['done'], ['new', 'new']], locked: [2] },
  {
    name: 'an optional one does not hold up the next',
    modules: [['new', 'new', 'new']],
    optional: [0],
    locked: [2],
  },
  {
    name: 'an optional one waits like any other',
    modules: [['new', 'new'], ['new']],
    optional: [1],
    locked: [1, 2],
  },
  {
    name: 'an optional one that was begun',
    modules: [['begun', 'new']],
    optional: [0],
    locked: [],
  },
  {
    name: 'an unrelated open optional lesson does not hide a reverse prerequisite',
    modules: [['new', 'new', 'new', 'new']],
    optional: [0, 2],
    prerequisite: [1, 3],
    locked: [1],
  },
  {
    name: 'an open optional prerequisite keeps the course in order',
    modules: [['new', 'new', 'new']],
    optional: [0],
    prerequisite: [1, 0],
    locked: [1, 2],
  },
  { name: 'the switch is off', inOrder: false, modules: [['new', 'new'], ['new']], locked: [] },
];
