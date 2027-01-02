import { useRef, useState } from 'react';
import { useFreshAfterLeaving } from '../../../../_ui/useFreshAfterLeaving';
import type { Part } from './brand-parts';
import type { BrandFailure } from './change';
import { COPY, messageOf } from './copy';
import type { Message } from './Outcome';
import { sendAll, type OnSaved } from './send-parts';
import { inTurn, type Turn } from './turn';
import type { PartOf } from './unpublished';
import type { Say as SetMessage, usePictures } from './use-pictures';

type ReadFiles = ReturnType<typeof usePictures>['pendingReads'];
interface Options {
  setMessage: SetMessage;
  /** That no answer came, until a later one says what is live. */
  unsure: [Message, SetMessage];
  turn: Turn;
  partsNow: () => readonly Part[];
  onSaved: OnSaved;
  onIconChanged?: () => void;
  /** Lets what saves itself go first. */
  onStart?: () => void;
  beforeSend: ((parts: readonly Part[]) => Promise<boolean> | undefined) | undefined;
}

/** Says why it did not work. */
function useFailure({ setMessage, unsure: [, setUnsure], onIconChanged }: Options) {
  const leaveStale = useFreshAfterLeaving();
  return (failure: BrandFailure, someSaved: boolean): void => {
    if (failure.kind === 'icon_changed') {
      onIconChanged?.();
    }
    const failed = messageOf(failure, someSaved);
    setMessage(failed);
    if (failed.unsure) {
      setUnsure(failed);
      leaveStale();
    }
  };
}

/** Publishes a snapshot and preserves later edits. Font uploads cannot confirm what is live. */
export function usePublish(options: Options) {
  const { setMessage, turn, partsNow, onSaved, beforeSend } = options;
  const [unsure, setUnsure] = options.unsure;
  const fail = useFailure(options);
  const [onWay, setOnWay] = useState<readonly PartOf[]>([]);
  const send = async (parts: readonly Part[]): Promise<boolean> => {
    setOnWay(parts.map(({ of }) => of));
    let someSaved = false;
    const saved: OnSaved = (part, brand, sent) => {
      someSaved = true;
      if (part.of !== 'font') {
        setUnsure(null);
      }
      setOnWay((before) => before.filter((of) => of !== part.of));
      onSaved(part, brand, sent);
    };
    const result = await inTurn(turn, () => sendAll(parts, saved));
    if (result?.kind === 'done') {
      if (unsure && parts.every(({ of }) => of === 'font')) {
        return false;
      }
      setMessage((before) => before ?? { tone: 'done', text: COPY.published });
      return partsNow().length === 0;
    }
    if (result) {
      fail(result, someSaved);
    }
    return result === null;
  };
  const start = () => {
    setMessage(null);
    options.onStart?.();
  };
  const finish = () => setOnWay([]);
  return { onWay, ...useSubmission(partsNow, send, beforeSend, start, finish) };
}

function useSubmission(
  partsNow: Options['partsNow'],
  send: (parts: readonly Part[]) => Promise<boolean>,
  beforeSend: Options['beforeSend'],
  start: () => void,
  finish: () => void,
) {
  const publishing = useRef(false);
  const [busy, setBusy] = useState(false);
  const publish = async (): Promise<boolean> => {
    if (publishing.current) {
      return false;
    }
    publishing.current = true;
    setBusy(true);
    start();
    try {
      const parts = partsNow();
      const ready = beforeSend?.(parts);
      if (!ready) {
        return await send(parts);
      }
      if (!(await ready)) {
        return false;
      }
      const requested = new Set(parts.map(({ of }) => of));
      return await send(partsNow().filter(({ of }) => requested.has(of)));
    } finally {
      publishing.current = false;
      setBusy(false);
      finish();
    }
  };
  return { busy, publish };
}

type PreparedPicture = Awaited<ReturnType<ReturnType<typeof usePictures>['prepare']>>;

/** Tracks explicit edits separately from the pending file reads becoming ready. */
export function usePublishEdits(setMessage: SetMessage) {
  const edits = useRef(0);
  const note = () => {
    edits.current += 1;
  };
  const track =
    <Args extends unknown[], Result>(apply: (...args: Args) => Result) =>
    (...args: Args) => {
      note();
      return apply(...args);
    };
  const say: SetMessage = (message) => {
    if (!message) {
      note();
    }
    setMessage(message);
  };
  const prepare = async (picture: Promise<PreparedPicture>): Promise<PreparedPicture> => {
    const prepared = await picture;
    return { ...prepared, apply: prepared.problem ? prepared.apply : track(prepared.apply) };
  };
  const waitFor = (read: ReadFiles) => (parts: readonly Part[]) => {
    const version = edits.current;
    const kinds = parts.flatMap(({ picture }) => (picture ? [picture.kind] : []));
    return read(kinds)?.then((readable) => {
      if (readable && version !== edits.current) {
        setMessage({ tone: 'failed', text: COPY.publishAgain });
        return false;
      }
      return readable;
    });
  };
  return { track, say, prepare, waitFor };
}
