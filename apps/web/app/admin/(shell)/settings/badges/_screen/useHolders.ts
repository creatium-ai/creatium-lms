import { useAsk } from '../../sign-in/_screen/useAsk';
import { useChanges } from '../../sign-in/_screen/useChanges';
import { giveBadgeAction, takeBadgeBackAction, type DoneResult } from '../_actions';
import { gaveText, tookText } from '../_copy';
import { badgeReason } from '../_reasons';

export interface Holder {
  id: string;
  name: string;
}

/** Gives a badge to one person, or takes it back. True when it was done. */
export function useHolders(badgeId: string) {
  const changes = useChanges();
  const taking = useAsk<Holder>();
  const run = async (call: () => Promise<DoneResult>, text: string): Promise<boolean> => {
    const result = (await changes.run(call)) as DoneResult | null;
    if (result === null) {
      return false;
    }
    const isDone = result.kind === 'done';
    changes.say(
      isDone
        ? { tone: 'done', text }
        : { tone: 'problem', text: badgeReason(result.reason, result.requestId) },
    );
    return isDone;
  };
  const give = ({ id, name }: Holder) => run(() => giveBadgeAction(badgeId, id), gaveText(name));
  const take = (): void => {
    const { asked } = taking;
    taking.close();
    if (asked) {
      void run(() => takeBadgeBackAction(badgeId, asked.id), tookText(asked.name));
    }
  };
  return { changes, taking, give, take };
}

export type Holders = ReturnType<typeof useHolders>;
