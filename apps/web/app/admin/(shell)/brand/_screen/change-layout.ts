import 'server-only';
import { LearnerLayoutChange } from '@open-lms/contracts';
import { saveLayout } from '../../../../_api/brand';
import { outcomeOf, type BrandResult } from './change';

/** Changes the background, text size or spacing of the learner screens. Read as untrusted. */
export async function changeLayout(input: unknown): Promise<BrandResult> {
  const change = LearnerLayoutChange.safeParse(input);
  return change.success ? outcomeOf(await saveLayout(change.data)) : { kind: 'invalid' };
}
