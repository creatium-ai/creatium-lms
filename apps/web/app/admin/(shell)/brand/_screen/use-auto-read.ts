import { useEffect, useRef } from 'react';

/** After the last key. An address that is still being typed is not read: a company has few tries. */
export const PAUSE_MS = 1000;

/** A name with an end such as ".com". After "www.yourcompany" that is still to come. */
const WHOLE =
  /^(?:https?:\/\/)?(?:www\.)?(?!www\.)(?:[^\s/?#:@.]+\.)+(?:\p{L}{2,}|xn--[a-z0-9-]+)(?:[/?#]\S*)?$/iu;

/** Whether this can be all of a website's address, `yourcompany.com` or one with https before it. */
export const isWholeAddress = (typed: string): boolean => WHOLE.test(typed.trim());

/** Reads a website without a click, once for each address that is typed. Only where it is `on`. */
export function useAutoRead(on: boolean, read: () => void) {
  const waiting = useRef<ReturnType<typeof setTimeout>>(undefined);
  const latest = useRef(read);
  useEffect(() => {
    latest.current = read;
  });
  const cancel = () => {
    clearTimeout(waiting.current);
    waiting.current = undefined;
  };
  useEffect(() => cancel, []);
  return {
    cancel,
    typed: (address: string) => {
      cancel();
      if (on && isWholeAddress(address)) {
        waiting.current = setTimeout(() => {
          cancel();
          latest.current();
        }, PAUSE_MS);
      }
    },
    /** Starts what still waits for the pause. */
    now: () => {
      if (waiting.current !== undefined) {
        cancel();
        latest.current();
      }
    },
  };
}
