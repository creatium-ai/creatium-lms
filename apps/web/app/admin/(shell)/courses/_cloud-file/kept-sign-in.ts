/** What the server keeps for one pick, by the word that stands for it now. */
export interface KeptSignIn {
  /** The word is this one from now on. */
  hold: (word: string) => void;
  /** A copy takes it over, and ends it. */
  handOver: () => void;
}

/** Has it forgotten once `signal` ends the pick, also when its word only comes after that. */
export function keptSignIn(signal: AbortSignal, forget: (word: string) => unknown): KeptSignIn {
  let held: string | null = null;
  const end = () => {
    if (held !== null) {
      forget(held);
      held = null;
    }
  };
  signal.addEventListener('abort', end, { once: true });
  return {
    hold: (word) => {
      held = word;
      if (signal.aborted) {
        end();
      }
    },
    handOver: () => {
      held = null;
    },
  };
}
