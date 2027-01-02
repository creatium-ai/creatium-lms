import { useState } from 'react';
import { UNSURE_MESSAGE } from '../../../../_ui/state-copy';

export type SwitchAnswer = 'saved' | 'unsure' | 'failed';

export const NOT_SAVED = 'That was not saved. Try again.';

/** A switch that saves itself, and goes back when it was not saved. */
export function useSavedSwitch(initial: boolean, save: (next: boolean) => Promise<SwitchAnswer>) {
  const [isOn, setIsOn] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const change = async (next: boolean): Promise<void> => {
    if (saving) {
      return;
    }
    setSaving(true);
    setProblem(null);
    setIsOn(next);
    const answer = await save(next).catch((): SwitchAnswer => 'unsure');
    setSaving(false);
    if (answer !== 'saved') {
      setIsOn(!next);
      setProblem(answer === 'unsure' ? UNSURE_MESSAGE : NOT_SAVED);
    }
  };
  return { isOn, saving, problem, change };
}
