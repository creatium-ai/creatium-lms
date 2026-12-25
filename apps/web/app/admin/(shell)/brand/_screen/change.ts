import 'server-only';
import {
  BRAND_PICTURES,
  BrandLook,
  LearnerThemeChoice,
  PictureBody,
  type Brand,
} from '@open-lms/contracts';
import { revalidatePath } from 'next/cache';
import type {
  AccountState,
  ApiFailure,
  ApiResult,
  CompanyLimit,
} from '../../../../_api/admin-call';
import {
  removePicture,
  saveLook,
  savePicture,
  saveTheme,
  viewOf,
  type BrandView,
  type PictureKind,
} from '../../../../_api/brand';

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
  { kind: 'done'; brand: BrandView } | PictureFailure;

export type PictureFailure = { kind: ChangeFailure } | CompanyLimit;

const WHY: Readonly<Record<ApiFailure['kind'], ChangeFailure>> = {
  signed_out: 'signed_out',
  account: 'signed_out',
  forbidden: 'refused',
  invalid: 'invalid',
  unavailable: 'unreachable',
  unreadable: 'unreachable',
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
  // The API turns a caller away before doing anything when it cannot check who they are.
  const nothingDone = answer.kind === 'unavailable' && answer.reason === 'auth';
  return { kind: nothingDone ? 'failed' : WHY[answer.kind] };
}

function outcomeOf(answer: ApiResult<Brand>): BrandResult {
  if (!answer.ok) {
    return pictureFailure(answer);
  }
  // Every page the browser keeps was drawn in the old look.
  revalidatePath('/', 'layout');
  return { kind: 'done', brand: viewOf(answer.data) };
}

const isKind = (kind: unknown): kind is PictureKind =>
  typeof kind === 'string' && Object.hasOwn(BRAND_PICTURES, kind);

// The inputs are read as untrusted, like any server action's.

export async function changeLook(input: unknown): Promise<BrandResult> {
  const look = BrandLook.safeParse(input);
  return look.success ? outcomeOf(await saveLook(look.data)) : INVALID;
}

export async function changeTheme(theme: unknown): Promise<BrandResult> {
  const choice = LearnerThemeChoice.safeParse({ theme });
  return choice.success ? outcomeOf(await saveTheme(choice.data)) : INVALID;
}

/** Sets a picture; null goes back to having none. */
export async function changePicture(kind: unknown, input: unknown): Promise<BrandResult> {
  if (!isKind(kind)) {
    return INVALID;
  }
  if (input === null) {
    return outcomeOf(await removePicture(kind));
  }
  const body = PictureBody.safeParse(input);
  return body.success ? outcomeOf(await savePicture(kind, body.data)) : INVALID;
}
