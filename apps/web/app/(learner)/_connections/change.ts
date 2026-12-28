import type { Connector } from '../_learning/model';
import { COACHES_FAILURE, coachesSaid, notConnected, removeFailure } from './connection-copy';

type Items = readonly Connector[];

/** Something the person changes about one of their accounts, and how to tell that it is made. */
export interface Change {
  id: string;
  isMade: (stored: Items) => boolean;
  madeIn: (items: Items) => Items;
  /** What to say once it is made, and when it is not. */
  done: string;
  refused: string;
}

const withOne = (id: string, change: (item: Connector) => Connector) => (items: Items) =>
  items.map((item) => (item.id === id ? change(item) : item));

export const removal = ({ id, name }: Connector): Change => ({
  id,
  isMade: (stored) => !stored.some((item) => item.id === id && item.connected),
  madeIn: withOne(id, notConnected),
  done: `${name} is disconnected.`,
  refused: removeFailure(name),
});

/** The person's yes or no to coaches using what is read from it. */
export const coachesAnswer = ({ id, name }: Connector, allowed: boolean): Change => ({
  id,
  isMade: (stored) => stored.some((item) => item.id === id && item.coachesMayUse === allowed),
  madeIn: withOne(id, (item) => ({ ...item, coachesMayUse: allowed })),
  done: coachesSaid(name, allowed),
  refused: COACHES_FAILURE,
});
