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
export type Picked = Partial<Record<PictureKind, PictureBody | null>> & {
  /** The icon seen when a website lookup started, even if another save has finished since. */
  iconVersion?: string;
};

const addressOf = (picked: PictureBody | null): string | null =>
  picked && `data:${picked.contentType};base64,${picked.data}`;

function shown(kind: PictureKind, picked: Picked, saved: BrandView): string | null {
  const own = picked[kind];
  return own === undefined ? saved[kind] : addressOf(own);
}

export const picturesOf = (
  picked: Picked,
  saved: BrandView,
): Record<PictureKind, string | null> => ({
  logo: shown('logo', picked, saved),
  icon: shown('icon', picked, saved),
  background: shown('background', picked, saved),
  signIn: shown('signIn', picked, saved),
  adminHome: shown('adminHome', picked, saved),
});

/** What a page knows was in use. Null: none was chosen. */
export interface Seen {
  looks: readonly (Partial<BrandLook> | null)[];
  themes: readonly (LearnerThemeId | null)[];
}

export interface Part {
  of: PartOf;
  colors?: Partial<BrandLook>;
  theme?: LearnerThemeId;
  /** It saves itself, so it is not what a website suggested. */
  itself?: boolean;
  /** What is sent, for a part that is a picture. */
  picture?: { kind: PictureKind; body: PictureBody | null };
  /** With `seen`, it is saved only if nobody changed it since. */
  send: (previous?: BrandView, seen?: Seen) => Promise<BrandResult>;
}

/** What is chosen, and not a picture. */
export interface Choice {
  explicitGold?: boolean;
  /** The colors of a website wait for Publish in `look`. These were chosen here, and are live until then. */
  own?: BrandLook;
  /** A withdrawn website suggestion follows even a publish already in progress. */
  followLive?: readonly (keyof BrandLook)[];
  look: BrandLook;
  theme: LearnerThemeId;
}

export const choiceOf = ({ look, theme }: BrandView, fallback: LearnerThemeId): Choice => ({
  look: look ?? STANDARD_LOOK,
  theme: theme ?? fallback,
});

/** Going back to the color in use brings back the accent in use with it. */
export const lookFor = (mainColor: string, look: BrandLook | null): BrandLook =>
  look?.mainColor === mainColor ? look : lookOf(mainColor);

/** Without the kinds that go back to none where none is in use: nothing changes there. */
export function changedPictures(picked: Picked, saved: BrandView): Picked {
  const changed = { ...picked };
  for (const kind of BRAND_PICTURE_KINDS) {
    if (picked[kind] === null && saved[kind] === null) {
      delete changed[kind];
    }
  }
  return changed;
}

/** What was sent and has no answer yet, and what was changed here. */
export const changesIn = (
  onWay: readonly PartOf[],
  waiting: readonly Part[],
): readonly PartOf[] => [...new Set([...onWay, ...waiting.map(({ of }) => of)])];

/** What was changed here and is not live, beside what is. */
export function stateOf(
  { look }: Choice,
  inUse: Choice,
  pictures: Picked,
  changes: readonly PartOf[],
) {
  return {
    changes,
    changed: changes.length > 0,
    liveTheme: inUse.theme,
    unsaved: { look: sameLook(look, inUse.look) ? null : look, pictures },
  };
}

/** The pictures chosen here. An icon also says which version it replaces. */
const pictureParts = (picked: Picked, iconVersion = 'none'): Part[] =>
  BRAND_PICTURE_KINDS.flatMap((kind): Part[] => {
    const body = picked[kind];
    if (body === undefined) {
      return [];
    }
    const send = () =>
      kind === 'icon'
        ? changePictureAction(kind, body, picked.iconVersion ?? iconVersion)
        : changePictureAction(kind, body);
    return [{ of: kind, picture: { kind, body }, send }];
  });

const themeSender =
  (theme: LearnerThemeId): Part['send'] =>
  (_previous, seen) =>
    seen ? changeThemeAction(theme, seen.themes) : changeThemeAction(theme);

const lookSender =
  (colors: Partial<BrandLook>, inUse: BrandLook): Part['send'] =>
  (previous, seen) => {
    // Publishing the theme first may have revealed a newer color.
    const latest = previous ? (previous.look ?? STANDARD_LOOK) : inUse;
    const other = colors.mainColor ? latest.accentColor : latest.mainColor;
    const rest = colors.mainColor && colors.accentColor ? [] : [other];
    return seen
      ? changeLookAction(
          colors,
          rest[0],
          seen.looks.map((look) => look ?? STANDARD_LOOK),
        )
      : changeLookAction(colors, ...rest);
  };

/** Only what changed is sent, one part at a time. */
export function partsOf(
  choice: Choice,
  inUse: Choice,
  picked: Picked,
  iconVersion?: string,
): Part[] {
  const { look, theme } = choice;
  const parts: Part[] = [];
  if (theme !== inUse.theme) {
    parts.push({ of: 'theme', theme, send: themeSender(theme) });
  }
  if (!sameLook(look, inUse.look)) {
    const colors = {
      ...(look.mainColor !== inUse.look.mainColor && { mainColor: look.mainColor }),
      ...(look.accentColor !== inUse.look.accentColor && { accentColor: look.accentColor }),
    };
    parts.push({
      of: 'look',
      colors,
      send: lookSender(colors, inUse.look),
    });
  }
  return [...parts, ...pictureParts(picked, iconVersion)];
}

/** While a suggestion waits for Publish: what is live until then. */
export const ownBeside = ({ look, own }: Choice, inUse: BrandLook): BrandLook | undefined =>
  sameLook(look, inUse) ? undefined : own;

const isAmong = (parts: readonly Part[], of: PartOf): boolean => parts.some((one) => one.of === of);

/**
 * What was chosen here, once an answer says how the brand is now. Another tab can have changed a
 * part since. One that was not changed here goes along with it, and one that is being sent does not.
 */
export function choiceAfter(
  { look, theme, explicitGold, followLive, own }: Choice,
  before: Choice,
  now: Choice,
  sent: readonly Part[],
): Choice {
  const pending = sent.find((part) => part.of === 'look');
  const after = (chosen: BrandLook, isKept: (key: keyof BrandLook) => unknown): BrandLook => {
    const color = (key: keyof BrandLook) =>
      !isKept(key) && chosen[key] === before.look[key] ? now.look[key] : chosen[key];
    return { mainColor: color('mainColor'), accentColor: color('accentColor') };
  };
  const next = after(look, (key) => pending?.colors?.[key] && !followLive?.includes(key));
  return {
    followLive,
    own:
      own && !sameLook(next, now.look)
        ? after(own, (key) => pending?.itself && pending.colors?.[key])
        : undefined,
    explicitGold: explicitGold && next.accentColor === look.accentColor,
    look: next,
    theme: !isAmong(sent, 'theme') && theme === before.theme ? now.theme : theme,
  };
}

/** The same for pictures: going back to none was no change where none was in use. */
export function picturesAfter(picked: Picked, before: BrandView, sent: readonly Part[]): Picked {
  const own = BRAND_PICTURE_KINDS.filter((kind) => isAmong(sent, kind));
  return {
    ...changedPictures(picked, before),
    ...Object.fromEntries(own.map((kind) => [kind, picked[kind]])),
  };
}
