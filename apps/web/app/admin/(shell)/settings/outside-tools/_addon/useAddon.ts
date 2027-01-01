'use client';

import type { AddonAccess, AddonRead } from '@open-lms/contracts';
import { useState } from 'react';
import type { Changes } from '../../sign-in/_screen/useChanges';
import { reasonText } from '../_copy/reasons';
import type { OutsideTool } from '../_state/tool';
import { NOTHING } from './access';
import { installAddonAction, readAddonAction } from './actions';
import { fileProblem } from './copy';
import type { InstallResult, ReadResult } from './install';

type Addon = Extract<AddonRead, { kind: 'addon' }>;
/** From the file, to what it asks for, to what its maker needs from us. */
export type AddonStep =
  | { at: 'file' }
  | { at: 'ask'; file: string; addon: Addon }
  | { at: 'done'; tool: OutsideTool; secret: string | null };

export function useAddon(changes: Changes) {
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
      setAllow(NOTHING);
      setStep({ at: 'ask', file, addon: read });
    } else if (read.kind === 'refused') {
      setProblem(reasonText(read.reason, read.requestId));
    } else {
      setProblem(fileProblem(read));
    }
  };

  const install = async (file: string): Promise<void> => {
    setProblem(null);
    const result = await changes.run<InstallResult>(() => installAddonAction({ file, allow }));
    if (result?.kind === 'installed') {
      setStep({ at: 'done', tool: result.tool, secret: result.secret });
    } else if (result?.kind === 'not_added') {
      setProblem(result.message);
    } else if (result?.kind === 'refused') {
      setProblem(reasonText(result.reason, result.requestId));
    }
  };
  return { step, allow, setAllow, problem, choose, install };
}
export type AddonForm = ReturnType<typeof useAddon>;
