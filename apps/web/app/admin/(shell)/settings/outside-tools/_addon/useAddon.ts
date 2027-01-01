'use client';

import type { AddonAccess, AddonRead } from '@open-lms/contracts';
import { useState } from 'react';
import type { Changes } from '../../sign-in/_screen/useChanges';
import { reasonText } from '../_copy/reasons';
import type { OutsideTool } from '../_state/tool';
import { firstTicks, NOTHING } from './access';
import { installAddonAction, readAddonAction, updateAddonAction } from './actions';
import { fileProblem } from './copy';
import type { InstallResult, ReadResult } from './install';

type Addon = Extract<AddonRead, { kind: 'addon' }>;
/** From the file, to what it asks for, to what its maker needs from us. */
export type AddonStep =
  | { at: 'file' }
  | { at: 'ask'; file: string; addon: Addon }
  | { at: 'done'; tool: OutsideTool; secret: string | null; isUpdate: boolean };

type NotRead = Exclude<ReadResult, Addon>;
type NotAdded = Exclude<InstallResult, { kind: 'installed' }>;
function whyNot(result: NotRead | NotAdded): string {
  if (result.kind === 'refused') {
    return reasonText(result.reason, result.requestId);
  }
  return result.kind === 'not_added' ? result.message : fileProblem(result);
}

/** `onUpdated`: it is done, and there is nothing its maker needs. */
export function useAddon(changes: Changes, onUpdated: () => void) {
  const [step, setStep] = useState<AddonStep>({ at: 'file' });
  const [allow, setAllow] = useState<AddonAccess>(NOTHING);
  const [problem, setProblem] = useState<string | null>(null);

  const choose = async (chosen: File): Promise<void> => {
    setProblem(null);
    const file = await chosen.text().catch(() => '');
    const read = await changes.run<ReadResult>(() => readAddonAction({ file }));
    if (read === null) {
      return;
    }
    if (read.kind === 'addon') {
      setAllow(firstTicks(read));
      setStep({ at: 'ask', file, addon: read });
    } else {
      setProblem(whyNot(read));
    }
  };

  const agree = async (file: string, { update }: Addon): Promise<void> => {
    setProblem(null);
    const result = await changes.run<InstallResult>(() =>
      update
        ? updateAddonAction({ file, allow, seen: update.seen })
        : installAddonAction({ file, allow }),
    );
    if (result === null) {
      return;
    }
    if (result.kind !== 'installed') {
      setProblem(whyNot(result));
    } else if (update && result.secret === null) {
      onUpdated();
    } else {
      const { tool, secret } = result;
      setStep({ at: 'done', tool, secret, isUpdate: update !== undefined });
    }
  };
  return { step, allow, setAllow, problem, choose, agree };
}
export type AddonForm = ReturnType<typeof useAddon>;
