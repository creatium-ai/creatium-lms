'use client';

import type { OrgUnit } from '@open-lms/contracts';
import { useCallback, useMemo, useRef, useState } from 'react';
import type { Answer } from '../_data/answer';
import { askData } from '../_data/client';
import type { UnitPage } from '../_data/unit-page';
import {
  emptyTree,
  groupOf,
  itemsOf,
  TOP,
  treeReducer,
  type TreeAction,
  type TreeState,
} from './tree-state';

export interface TreeStore {
  state: TreeState;
  /** The state right after the last change, before React has drawn it. */
  now: () => TreeState;
  dispatch: (action: TreeAction) => void;
  /** Loads the next page, or rereads a group's first page after a possibly saved change. */
  load: (group: string, mode?: 'refresh') => Promise<void>;
  /** Opens a unit, loading what is under it the first time. */
  open: (id: string) => void;
  /** Opens every unit above this one, so it is on screen even when its page is far down. */
  reveal: (unit: OrgUnit) => Promise<void>;
}

const started = (first: Answer<UnitPage>): TreeState =>
  treeReducer(emptyTree(), loadedAction(TOP, first, false));

function useChanges(first: Answer<UnitPage>): Pick<TreeStore, 'state' | 'now' | 'dispatch'> {
  const [state, setState] = useState(() => started(first));
  const latest = useRef(state);
  const now = useCallback(() => latest.current, []);
  const dispatch = useCallback((action: TreeAction) => {
    latest.current = treeReducer(latest.current, action);
    setState(latest.current);
  }, []);
  return { state, now, dispatch };
}

type Changes = Pick<TreeStore, 'now' | 'dispatch'>;

/** A page of a group. Read again when the tree was changed meanwhile: it may hold a unit since moved. */
async function readPage(
  now: TreeStore['now'],
  group: string,
  cursor: string | null,
): Promise<Answer<UnitPage>> {
  const { edits } = now();
  const answer = await askData<UnitPage>({
    view: 'units',
    progress: 'true',
    ...(group === TOP ? {} : { parent: group }),
    ...(cursor === null ? {} : { cursor }),
  });
  return now().edits === edits ? answer : readPage(now, group, cursor);
}

function loadedAction(group: string, answer: Answer<UnitPage>, more: boolean): TreeAction {
  if (answer.ok) {
    const { items, nextCursor, progress } = answer.data;
    return { type: 'loaded', group, units: items, next: nextCursor, more, progress };
  }
  return answer.problem === 'not_found' && group !== TOP
    ? { type: 'deleted', id: group }
    : { type: 'failed', group };
}

function useLoad({ now, dispatch }: Changes): TreeStore['load'] {
  const running = useRef(new Map<string, Promise<void>>());
  const queued = useRef(new Map<string, Promise<void>>());
  const retryRefresh = useRef(new Set<string>());
  return useCallback(
    function load(group: string, mode?: 'refresh'): Promise<void> {
      const waiting = queued.current.get(group);
      if (waiting) {
        return waiting;
      }
      const already = running.current.get(group);
      if (already) {
        if (mode !== 'refresh') {
          return already;
        }
        // The earlier page may have been read before the save. Queue one fresh read behind it.
        const next = already.then(() => {
          queued.current.delete(group);
          return load(group, mode);
        });
        queued.current.set(group, next);
        return next;
      }
      // The tree's normal retry row must reread the first page when that refresh failed.
      const refresh = mode === 'refresh' || retryRefresh.current.has(group);
      const cursor = refresh ? null : groupOf(now(), group).next;
      const ask = async (): Promise<void> => {
        const answer = await readPage(now, group, cursor);
        running.current.delete(group);
        const result = loadedAction(group, answer, cursor !== null);
        const keepRefresh = refresh && result.type === 'failed';
        retryRefresh.current[keepRefresh ? 'add' : 'delete'](group);
        dispatch(result);
      };
      dispatch({ type: 'loading', group });
      const loading = ask();
      running.current.set(group, loading);
      return loading;
    },
    [now, dispatch],
  );
}

/** Reads a unit the loaded pages do not hold, or nothing when it cannot be read. */
async function readUnit(id: string): Promise<OrgUnit | null> {
  const answer = await askData<OrgUnit>({ view: 'unit', id });
  return answer.ok ? answer.data : null;
}

function useReveal({ now, dispatch }: Changes, load: TreeStore['load']): TreeStore['reveal'] {
  return useCallback(
    async (unit) => {
      const { focused } = now();
      const above = unit.path.map((step) => step.id);
      const groups = [TOP, ...above];
      await Promise.all(
        groups
          .filter((group) => groupOf(now(), group).status === 'idle')
          .map((group) => load(group)),
      );
      await Promise.all(
        [...above, unit.id].map(async (id, index) => {
          const group = groups[index] ?? TOP;
          if (itemsOf(now(), group).includes(id)) {
            return;
          }
          const missing = id === unit.id ? unit : await readUnit(id);
          if (missing) {
            dispatch({ type: 'pin', group, unit: missing });
          }
        }),
      );
      above.forEach((id) => dispatch({ type: 'expand', id }));
      // Someone who has moved on in the tree meanwhile is left where they are.
      if (now().focused === focused) {
        dispatch({ type: 'focus', key: unit.id });
      }
    },
    [now, dispatch, load],
  );
}

/** What the tree holds, kept while units are chosen, and the ways to load more of it. */
export function useTreeStore(first: Answer<UnitPage>): TreeStore {
  const { state, now, dispatch } = useChanges(first);
  const load = useLoad({ now, dispatch });
  const reveal = useReveal({ now, dispatch }, load);
  const open = useCallback(
    (id: string) => {
      dispatch({ type: 'expand', id });
      const { status } = groupOf(now(), id);
      if (status === 'idle' || status === 'failed') {
        void load(id);
      }
    },
    [now, dispatch, load],
  );
  return useMemo(
    () => ({ state, now, dispatch, load, open, reveal }),
    [state, now, dispatch, load, open, reveal],
  );
}
