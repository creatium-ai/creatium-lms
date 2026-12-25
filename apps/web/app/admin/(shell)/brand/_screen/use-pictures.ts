import type { PictureBody } from '@open-lms/contracts';
import { useRef, useState } from 'react';
import type { PictureKind } from '../../../../_api/brand';
import type { Picked } from './brand-parts';
import { COPY } from './copy';
import type { Message } from './Outcome';
import { shrinkFor } from './shrink';
import { whyNot } from './why-not';

export type Say = (message: Message) => void;

/** The picture in a file as it is sent, or why it cannot be. */
async function readFile(kind: PictureKind, file: File) {
  const body = await shrinkFor(kind, file);
  return { body, problem: body ? null : await whyNot(file) };
}

/** The pictures chosen here, and taking one out once it is live. */
function usePicked() {
  const [picked, setPicked] = useState<Picked>({});
  // As it is now, also for a click made before the last picture was read.
  const now = useRef<Picked>({});
  const change = (next: Picked) => {
    now.current = next;
    setPicked(next);
  };
  const put = (kind: PictureKind, body: PictureBody | null | undefined) =>
    change({ ...now.current, [kind]: body });
  /** What was sent is live. What was chosen meanwhile is not, and stays. */
  const published = (kind: PictureKind, sent: PictureBody | null) => {
    if (now.current[kind] === sent) {
      put(kind, undefined);
    }
  };
  return { picked, now, change, put, published };
}

/** The same with files. Reading a large one takes seconds, and more can happen meanwhile. */
export function usePictures(say: Say) {
  const chosen = usePicked();
  const reading = useRef(new Set<Promise<boolean>>());
  const round = useRef(0);
  const read = async (kind: PictureKind, file: File): Promise<boolean> => {
    const started = round.current;
    say(null);
    const { body, problem } = await readFile(kind, file);
    if (started !== round.current) {
      return true;
    }
    if (problem) {
      say({ tone: 'failed', text: COPY[problem] });
    } else {
      chosen.put(kind, body);
    }
    return !problem;
  };
  const pick = async (kind: PictureKind, file: File) => {
    const job = read(kind, file);
    reading.current.add(job);
    await job;
    reading.current.delete(job);
  };
  const settled = async () => (await Promise.all(reading.current)).every(Boolean);
  const clear = () => {
    round.current += 1;
    chosen.change({});
  };
  return { ...chosen, pick, settled, clear };
}
