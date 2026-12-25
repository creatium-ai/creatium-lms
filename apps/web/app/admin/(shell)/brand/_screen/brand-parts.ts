import {
  BRAND_PICTURE_KINDS,
  type BrandLook,
  type LearnerThemeId,
  type PictureBody,
} from '@open-lms/contracts';
import type { BrandView, PictureKind } from '../../../../_api/brand';
import { sameLook, STANDARD_LOOK } from '../../../../_brand/palette';
import { lookOf } from '../../../_brand/pick-color';
import { changeLookAction, changePictureAction, changeThemeAction } from './actions';
import type { BrandResult } from './change';
import type { PartOf } from './unpublished';

/** A picture chosen here and not published. Null: go back to having none. */
export type Picked = Partial<Record<PictureKind, PictureBody | null>>;

export interface Part {
  of: PartOf;
  send: () => Promise<BrandResult>;
}

/** What is chosen, and not a picture. */
export interface Choice {
  look: BrandLook;
  theme: LearnerThemeId;
}

export const choiceOf = ({ look, theme }: BrandView, fallback: LearnerThemeId): Choice => ({
  look: look ?? STANDARD_LOOK,
  theme: theme ?? fallback,
});

/** Going back to the color in use brings back the accent in use with it. */
export const lookFor = (mainColor: string, { look }: BrandView): BrandLook =>
  look?.mainColor === mainColor ? look : lookOf(mainColor);

/** Only what changed is sent, one part at a time. */
export function partsOf(choice: Choice, inUse: Choice, picked: Picked): Part[] {
  const { look, theme } = choice;
  const pictures = BRAND_PICTURE_KINDS.flatMap((kind): Part[] => {
    const body = picked[kind];
    return body === undefined ? [] : [{ of: kind, send: () => changePictureAction(kind, body) }];
  });
  const parts: Part[] = [];
  if (theme !== inUse.theme) {
    parts.push({ of: 'theme', send: () => changeThemeAction(theme) });
  }
  if (!sameLook(look, inUse.look)) {
    parts.push({ of: 'look', send: () => changeLookAction(look) });
  }
  return [...parts, ...pictures];
}

export type OnSaved = (part: PartOf, brand: BrandView) => void;

/** Stops at the first part that fails. Publishing again then sends only what is not saved yet. */
export async function sendAll(
  parts: readonly Part[],
  onSaved: OnSaved,
): Promise<BrandResult | null> {
  let last: BrandResult | null = null;
  for (const { of, send } of parts) {
    // A call that never left throws; the person needs the same words as for no answer.
    last = await send().catch((): BrandResult => ({ kind: 'unreachable' }));
    if (last.kind !== 'done') {
      return last;
    }
    onSaved(of, last.brand);
  }
  return last;
}
