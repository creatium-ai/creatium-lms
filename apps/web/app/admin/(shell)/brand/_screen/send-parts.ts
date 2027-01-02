import type { BrandView } from '../../../../_api/brand';
import type { Part } from './brand-parts';
import type { BrandResult } from './change';

/** `sent` is that part and those that are sent after it. */
export type OnSaved = (part: Part, brand: BrandView, sent: readonly Part[]) => void;

/** Stops at the first part that fails. Publishing again then sends only what is not saved yet. */
export async function sendAll(
  parts: readonly Part[],
  onSaved: OnSaved,
): Promise<BrandResult | null> {
  let previous: BrandView | undefined;
  for (const [at, part] of parts.entries()) {
    // A call that never left throws; the person needs the same words as for no answer.
    const last = await part.send(previous).catch((): BrandResult => ({ kind: 'unreachable' }));
    if (last.kind !== 'done') {
      return last;
    }
    previous = last.brand;
    onSaved(part, last.brand, parts.slice(at));
  }
  return previous ? { kind: 'done', brand: previous } : null;
}
