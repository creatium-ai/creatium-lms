import { z } from 'zod';

/** What the window of a sign-in tells the page that opened it. Both are of this site. */
const CHANNEL = 'cloud-file';

const Answer = z.object({
  /** Made for one sign-in, so a page only hears its own. */
  state: z.string().min(1),
  code: z.string(),
  /** Picked at the provider, where that is how it works. */
  fileId: z.string(),
  /** Nothing was allowed, or it went wrong there. */
  refused: z.boolean(),
});
export type CloudAnswer = z.infer<typeof Answer>;

export function tellAnswer(answer: CloudAnswer): void {
  const channel = new BroadcastChannel(CHANNEL);
  channel.postMessage(answer);
  channel.close();
}

/** Waits for the answer to one sign-in. Null once `signal` ends it. */
export function hearAnswer(state: string, signal: AbortSignal): Promise<CloudAnswer | null> {
  return new Promise((resolve) => {
    const channel = new BroadcastChannel(CHANNEL);
    const end = (answer: CloudAnswer | null) => {
      channel.close();
      resolve(answer);
    };
    channel.onmessage = ({ data }: MessageEvent<unknown>) => {
      const answer = Answer.safeParse(data);
      if (answer.success && answer.data.state === state) {
        end(answer.data);
      }
    };
    signal.addEventListener('abort', () => end(null), { once: true });
  });
}
