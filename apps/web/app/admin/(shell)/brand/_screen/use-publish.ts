import { useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { useFreshAfterLeaving } from '../../../../_ui/useFreshAfterLeaving';
import { sendAll, type OnSaved, type Part } from './brand-parts';
import { COPY, messageOf } from './copy';
import type { Message } from './Outcome';
import type { PartOf } from './unpublished';
import type { usePictures } from './use-pictures';

type SetMessage = Dispatch<SetStateAction<Message>>;
type ReadFiles = ReturnType<typeof usePictures>['pendingReads'];
interface Options {
  setMessage: SetMessage;
  partsNow: () => readonly Part[];
  onSaved: OnSaved;
  onIconChanged?: () => void;
  beforeSend: ((parts: readonly Part[]) => Promise<boolean> | undefined) | undefined;
}

/** Publishes a snapshot and preserves edits made while its writes are in flight. */
export function usePublish({ setMessage, partsNow, onSaved, beforeSend, onIconChanged }: Options) {
  const leaveStale = useFreshAfterLeaving();
  const [onWay, setOnWay] = useState<readonly PartOf[]>([]);
  const [unsure, setUnsure] = useState<Message>(null);
  const send = async (parts: readonly Part[]): Promise<boolean> => {
    setOnWay(parts.map(({ of }) => of));
    let someSaved = false;
    const result = await sendAll(parts, (part, brand, sent) => {
      someSaved = true;
      // Font uploads return a version only. They cannot confirm what is live.
      if (part.of !== 'font') {
        setUnsure(null);
      }
      setOnWay((before) => before.filter((of) => of !== part.of));
      onSaved(part, brand, sent);
    });
    if (result?.kind === 'done') {
      if (unsure && parts.every(({ of }) => of === 'font')) {
        return false;
      }
      setMessage((before) => before ?? { tone: 'done', text: COPY.published });
      return partsNow().length === 0;
    }
    if (result) {
      if (result.kind === 'icon_changed') {
        onIconChanged?.();
      }
      const failed = messageOf(result, someSaved);
      setMessage(failed);
      if (failed.unsure) {
        setUnsure(failed);
        leaveStale();
      }
    }
    return result === null;
  };
  const start = () => setMessage(null);
  const finish = () => setOnWay([]);
  const { busy, publish } = useSubmission(partsNow, send, beforeSend, start, finish);
  return { busy, onWay, unsure, publish };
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
  const say = (message: Message) => {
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
