import 'server-only';
import {
  BRAND_PICTURES,
  BrandLookChange,
  COMPANY_HEADERS,
  LearnerThemeChoice,
  PictureBody,
  BrandLook,
  type Brand,
} from '@open-lms/contracts';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import type {
  AccountState,
  ApiFailure,
  ApiResult,
  CompanyLimit,
} from '../../../../_api/admin-call';
import {
  readBrandToEdit,
  removePicture,
  saveLook,
  savePicture,
  saveTheme,
  viewFor,
  type BrandView,
  type PictureKind,
} from '../../../../_api/brand';
import { STANDARD_LOOK } from '../../../../_brand/palette';
import { companyHeaders } from '../../../../_lms/open-lms';
import { mayBeDone } from '../../../../_api/may-be-done';

export type ChangeFailure =
  | 'invalid'
  | 'refused'
  | 'signed_out'
  /** Another LMS was opened in this browser, so the API refused the page of this one. */
  | 'company_changed'
  | 'company_closed'
  | 'deactivated'
  | 'failed'
  /** No answer that can be read came, so it may or may not have been saved. */
  | 'unreachable';

export type BrandResult =
  /** `brand` is how the organisation looks now. */
  { kind: 'done'; brand: BrandView } | BrandFailure;

export type BrandFailure =
  | PictureFailure
  | { kind: 'icon_changed' }
  /** Someone else changed the same colors or theme, so nothing was saved over it. */
  | { kind: 'brand_changed' };

export type PictureFailure = { kind: ChangeFailure } | CompanyLimit;

const WHY: Readonly<Record<ApiFailure['kind'], ChangeFailure>> = {
  signed_out: 'signed_out',
  account: 'signed_out',
  forbidden: 'refused',
  invalid: 'invalid',
  unavailable: 'failed',
  unreadable: 'failed',
  not_found: 'failed',
  conflict: 'failed',
  too_broad: 'failed',
  error: 'failed',
};
const INVALID: BrandResult = { kind: 'invalid' };

/** Signing in again helps with none of these, so each has words of its own. */
const OWN_REASONS = ['company_changed', 'company_closed', 'deactivated'] as const;
type OwnReason = (typeof OWN_REASONS)[number];
const isOwnReason = (state: AccountState): state is OwnReason =>
  OWN_REASONS.some((reason) => reason === state);

/** Why a change was not saved, in the words this page and the coach's have for it. */
export function pictureFailure(answer: ApiFailure): PictureFailure {
  if (answer.kind === 'conflict' && answer.companyLimit) {
    return answer.companyLimit;
  }
  if (answer.kind === 'account' && isOwnReason(answer.state)) {
    return { kind: answer.state };
  }
  return { kind: mayBeDone(answer) ? 'unreachable' : WHY[answer.kind] };
}

export async function outcomeOf(
  answer: ApiResult<Brand>,
  kind?: PictureKind,
): Promise<BrandResult> {
  if (!answer.ok) {
    if (kind === 'icon' && answer.kind === 'conflict' && !answer.companyLimit) {
      return { kind: 'icon_changed' };
    }
    return pictureFailure(answer);
  }
  // Every page the browser keeps was drawn in the old look.
  revalidatePath('/', 'layout');
  const page = (await companyHeaders())[COMPANY_HEADERS.page] ?? null;
  return { kind: 'done', brand: viewFor(answer.data, page) };
}

const isKind = (kind: unknown): kind is PictureKind =>
  typeof kind === 'string' && Object.hasOwn(BRAND_PICTURES, kind);

// The inputs are read as untrusted, like any server action's.

/**
 * For a change that saves itself: the person did not press a button for it, so it must not go over
 * what someone else saved since this page was read. Null: it may be saved. Sent again after an
 * answer that never came, it can be there already, and then nothing is left to do.
 */
async function meanwhile(
  isSeen: (brand: Brand) => boolean,
  isThere: (brand: Brand) => boolean,
): Promise<BrandResult | null> {
  const latest = await readBrandToEdit();
  if (!latest.ok) {
    const failure = pictureFailure(latest);
    return failure.kind === 'unreachable' ? { kind: 'failed' } : failure;
  }
  if (isThere(latest.data)) {
    return outcomeOf(latest);
  }
  return isSeen(latest.data) ? null : { kind: 'brand_changed' };
}

function lookMeanwhile(
  change: Partial<BrandLook>,
  seen: readonly Partial<BrandLook>[],
): Promise<BrandResult | null> {
  const fields = (['mainColor', 'accentColor'] as const).filter((field) => change[field]);
  const isOneOf = (looks: readonly Partial<BrandLook>[]) => (brand: Brand) =>
    fields.every((field) =>
      looks.some((look) => look[field] === (brand.look ?? STANDARD_LOOK)[field]),
    );
  return meanwhile(isOneOf(seen), isOneOf([change]));
}

/**
 * `seen`: the colors the page knows of, for a change that saves itself: those it showed, and those
 * it sent without an answer.
 */
export async function changeLook(
  input: unknown,
  expectedOther?: string,
  seen?: unknown,
): Promise<BrandResult> {
  const look = BrandLookChange.safeParse(input);
  const before = BrandLook.partial().array().optional().safeParse(seen);
  if (!look.success || !before.success) {
    return INVALID;
  }
  const stopped = before.data && (await lookMeanwhile(look.data, before.data));
  if (stopped) {
    return stopped;
  }
  const { mainColor, accentColor } = look.data;
  const answer = await saveLook(look.data);
  if (answer.ok || answer.kind !== 'invalid' || (mainColor && accentColor) || !expectedOther) {
    return outcomeOf(answer);
  }
  return retryLook(look.data, expectedOther);
}

// Older APIs require both colors. Check the untouched one again before sending a pair.
async function retryLook(
  { mainColor, accentColor }: Partial<BrandLook>,
  expectedOther: string,
): Promise<BrandResult> {
  const latest = await readBrandToEdit();
  if (!latest.ok) {
    return INVALID;
  }
  const current = latest.data.look ?? STANDARD_LOOK;
  const other = mainColor ? current.accentColor : current.mainColor;
  if (other !== expectedOther) {
    return INVALID;
  }
  return outcomeOf(
    await saveLook({
      mainColor: mainColor ?? current.mainColor,
      accentColor: accentColor ?? current.accentColor,
    }),
  );
}

/** `seen`: the themes the page knows of, in the same way. */
export async function changeTheme(theme: unknown, seen?: unknown): Promise<BrandResult> {
  const choice = LearnerThemeChoice.safeParse({ theme });
  const before = LearnerThemeChoice.shape.theme.array().optional().safeParse(seen);
  if (!choice.success || !before.success) {
    return INVALID;
  }
  const isOneOf = (themes: readonly unknown[]) => (brand: Brand) => themes.includes(brand.theme);
  const stopped = before.data && (await meanwhile(isOneOf(before.data), isOneOf([theme])));
  return stopped || outcomeOf(await saveTheme(choice.data));
}

/** Sets a picture; null goes back to having none. */
export async function changePicture(
  kind: unknown,
  input: unknown,
  version?: unknown,
): Promise<BrandResult> {
  if (!isKind(kind)) {
    return INVALID;
  }
  const body = PictureBody.nullable().safeParse(input);
  if (kind === 'icon' && version === undefined) {
    return { kind: 'icon_changed' };
  }
  const expected = z
    .union([z.uuid(), z.literal('none')])
    .optional()
    .safeParse(version);
  if (!body.success || !expected.success) {
    return INVALID;
  }
  const answer =
    body.data === null
      ? await removePicture(kind, undefined, expected.data)
      : await savePicture(kind, body.data, undefined, expected.data);
  return outcomeOf(answer, kind);
}
