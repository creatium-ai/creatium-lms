import { BRAND_PICTURE_KINDS, type PictureBody } from '@open-lms/contracts';
import { useRef, useState } from 'react';
import type { PictureKind } from '../../../../_api/brand';
import type { Picked } from './brand-parts';
import { COPY } from './copy';
import type { Message } from './Outcome';
import { shrinkFor } from './shrink';
import { whyNot } from './why-not';

export type Say = React.Dispatch<React.SetStateAction<Message>>;

/** The picture in a file as it is sent, or why it cannot be. */
async function readFile(kind: PictureKind, file: File) {
  const body = await shrinkFor(kind, file);
  return { body, problem: body ? null : await whyNot(file) };
}

/** The pictures chosen here, and taking one out once it is live. */
function usePicked(moveOn: (kind: PictureKind) => void) {
  const [picked, setPicked] = useState<Picked>({});
  // As it is now, also for a click made before the last picture was read.
  const now = useRef<Picked>({});
  const change = (next: Picked) => {
    now.current = next;
    setPicked(next);
  };
  const put = (kind: PictureKind, body: PictureBody | null | undefined, iconVersion?: string) =>
    change({ ...now.current, [kind]: body, ...(kind === 'icon' && { iconVersion }) });
  /** Forget just this version, leaving any newer choice in place. */
  const discard = (kind: PictureKind, body = picked[kind]) => {
    if (body !== undefined && now.current[kind] === body) {
      put(kind, undefined);
    }
  };
  const putBack = (pictures: Picked) => {
    BRAND_PICTURE_KINDS.forEach(moveOn);
    change(pictures);
  };
  return { picked, now, change, put, discard, putBack };
}

function waitForPending(
  kinds: readonly PictureKind[],
  newest: ReadonlyMap<PictureKind, Promise<void>>,
  failed: ReadonlyMap<PictureKind, number>,
) {
  const pending = kinds.flatMap((kind) => {
    const job = newest.get(kind);
    const before = failed.get(kind);
    return job ? [job.then(() => failed.get(kind) === before)] : [];
  });
  return pending.length
    ? Promise.all(pending).then((results) => results.every(Boolean))
    : undefined;
}

function watchFiles(
  newest: ReadonlyMap<PictureKind, Promise<void>>,
  failures: React.RefObject<number>,
) {
  const before = failures.current;
  return async (): Promise<boolean> => {
    // Another file can be chosen while these are read.
    while (newest.size > 0) {
      await Promise.all(newest.values());
    }
    return failures.current === before;
  };
}

/** Which files are being read, for each picture only the one chosen last. */
function useReading() {
  const newest = useRef(new Map<PictureKind, Promise<void>>());
  const [reading, setReading] = useState<PictureKind[]>([]);
  const forget = (kind: PictureKind) => {
    if (newest.current.delete(kind)) {
      setReading([...newest.current.keys()]);
    }
  };
  const failures = useRef(0);
  const failedByKind = useRef(new Map<PictureKind, number>());
  /** Moved on whenever a picture is chosen or taken away, so an older read knows it is late. */
  const turns = useRef<Partial<Record<PictureKind, number>>>({});
  const moveOn = (kind: PictureKind): (() => boolean) => {
    const turn = (turns.current[kind] ?? 0) + 1;
    turns.current[kind] = turn;
    forget(kind);
    return () => turns.current[kind] === turn;
  };
  const keep = async (kind: PictureKind, isNewest: () => boolean, job: Promise<void>) => {
    newest.current.set(kind, job);
    setReading([...newest.current.keys()]);
    await job;
    if (isNewest()) {
      forget(kind);
    }
  };
  const fail = (kind: PictureKind) => {
    failures.current += 1;
    failedByKind.current.set(kind, failures.current);
  };
  const watchReads = () => watchFiles(newest.current, failures);
  const pendingReads = (kinds: readonly PictureKind[]) =>
    waitForPending(kinds, newest.current, failedByKind.current);
  const isReading = (kind: PictureKind) => newest.current.has(kind);
  return { reads: { reading, watchReads, pendingReads }, isReading, moveOn, keep, fail };
}

/** The same with files. Reading a large one takes seconds, and more can happen meanwhile. */
export function usePictures(say: Say) {
  const { reads, isReading, moveOn, keep, fail } = useReading();
  const { put, putBack, ...chosen } = usePicked(moveOn);
  // A canceled website lookup must not displace a manual file that is still being read.
  const prepare = async (kind: PictureKind, file: File, version?: string) => {
    const { body, problem } = await readFile(kind, file);
    const apply = () => {
      if (problem) {
        fail(kind);
        say({ tone: 'failed', text: COPY[problem], picture: kind });
        return false;
      }
      moveOn(kind);
      put(kind, body, version);
      say((old) => (old?.picture === kind ? null : old));
      return true;
    };
    return { problem, apply };
  };
  const pick = (kind: PictureKind, file: File, onPicked?: () => void): Promise<void> => {
    say(null);
    const isNewest = moveOn(kind);
    const job = prepare(kind, file).then(({ apply }) => {
      if (isNewest() && apply()) {
        onPicked?.();
      }
    });
    return keep(kind, isNewest, job);
  };
  const remove = (kind: PictureKind) => {
    say(null);
    moveOn(kind);
    put(kind, null);
  };
  const editingIcon = () => isReading('icon') || chosen.now.current.icon !== undefined;
  const actions = { pick, prepare, remove, putBack, clear: () => putBack({}) };
  return { ...chosen, ...reads, ...actions, editingIcon, isReading };
}
