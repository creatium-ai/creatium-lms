import 'server-only';
import {
  Brand,
  BRAND_PICTURE_KINDS,
  BRAND_PICTURES,
  BrandPicture,
  type BrandLook,
  type BrandPictureKind,
  type LearnerLayout,
  type LearnerLayoutChange,
  type LearnerThemeChoice,
  type LearnerThemeId,
  type PictureBody,
} from '@open-lms/contracts';
import { cache } from 'react';
import { callAdminApi, type ApiResult as AdminResult, type ApiSession } from './admin-call';
import { forLms } from '../_lms/page-param';
import { callApi, type ApiCallContext, type ApiResult } from './call';

export type PictureKind = BrandPictureKind;

/** How the organisation looks, with addresses a browser can load its pictures from. */
export type BrandView = {
  /** The version an admin can replace or reset. Missing when there was no icon. */
  iconVersion?: string;
  /** Null: nobody has named it yet, or it could not be read. */
  name: string | null;
  look: BrandLook | null;
  /** The learner theme that was picked; null while none was. */
  theme: LearnerThemeId | null;
  /** Background, text size and spacing of the learner screens. Missing: the standard ones. */
  layout?: LearnerLayout;
  /** The API gave no usable answer, so nothing here says what was picked. */
  isUnread?: true;
  /** On only after an admin has shared the app. */
  desktopApp?: true;
} & Record<PictureKind, string | null>;

const PLAIN: BrandView = {
  name: null,
  look: null,
  theme: null,
  logo: null,
  background: null,
  signIn: null,
  icon: null,
  adminHome: null,
};

// A new version is a new address, so no browser keeps showing the old picture.
const addressOf = (kind: PictureKind, picture: { version: string } | null): string | null =>
  picture && `/learner-api/me/${BRAND_PICTURES[kind]}?v=${encodeURIComponent(picture.version)}`;

export const viewOf = (brand: Brand): BrandView => ({
  ...PLAIN,
  name: brand.name,
  look: brand.look,
  theme: brand.theme,
  ...(brand.layout && { layout: brand.layout }),
  ...(brand.desktopApp ? { desktopApp: true as const } : {}),
  ...(brand.icon && { iconVersion: brand.icon.version }),
  ...Object.fromEntries(BRAND_PICTURE_KINDS.map((kind) => [kind, addressOf(kind, brand[kind])])),
});

/** The same with every picture of that LMS, also while another one is open in this browser. */
export function viewFor(brand: Brand, lms: string | null): BrandView {
  const view = viewOf(brand);
  const own = BRAND_PICTURE_KINDS.map((kind) => {
    const address = view[kind];
    return [kind, address && forLms(address, lms)];
  });
  return { ...view, ...Object.fromEntries(own) };
}

export const readBrand = (context?: ApiCallContext): Promise<ApiResult<Brand>> =>
  callApi({ method: 'GET', path: '/me/brand', shape: Brand }, context);

export const readPicture = (
  kind: PictureKind,
  context?: ApiCallContext,
): Promise<ApiResult<BrandPicture>> =>
  callApi(
    { method: 'GET', path: `/me/brand/${BRAND_PICTURES[kind]}`, shape: BrandPicture },
    context,
  );

/**
 * The organisation's own look. Colors and pictures are never worth a failed page, so an API that
 * cannot answer gives the standard look.
 */
export const loadBrand = cache(async (): Promise<BrandView> => {
  const brand = await readBrand();
  return brand.ok ? viewOf(brand.data) : { ...PLAIN, isUnread: true };
});

/** The saved look for the page that changes it, which must know when it could not be read. */
export const readBrandToEdit = (session?: ApiSession): Promise<AdminResult<Brand>> =>
  callAdminApi({ path: '/me/brand', shape: Brand }, session);

export const saveLook = (
  body: Partial<BrandLook>,
  session?: ApiSession,
): Promise<AdminResult<Brand>> =>
  callAdminApi({ method: 'PUT', path: '/admin/brand/look', body, shape: Brand }, session);

export const saveTheme = (
  body: LearnerThemeChoice,
  session?: ApiSession,
): Promise<AdminResult<Brand>> =>
  callAdminApi({ method: 'PUT', path: '/admin/brand/theme', body, shape: Brand }, session);

export const saveLayout = (
  body: LearnerLayoutChange,
  session?: ApiSession,
): Promise<AdminResult<Brand>> =>
  callAdminApi({ method: 'PUT', path: '/admin/brand/layout', body, shape: Brand }, session);

const picturePath = (kind: PictureKind) =>
  kind === 'icon' ? '/admin/brand/v2/icon' : `/admin/brand/${BRAND_PICTURES[kind]}`;

export const savePicture = (
  kind: PictureKind,
  body: PictureBody,
  session?: ApiSession,
  version?: string,
): Promise<AdminResult<Brand>> =>
  callAdminApi(
    {
      method: 'PUT',
      path: picturePath(kind),
      query: kind === 'icon' ? { version } : undefined,
      body,
      shape: Brand,
    },
    session,
  );

export const removePicture = (
  kind: PictureKind,
  session?: ApiSession,
  version?: string,
): Promise<AdminResult<Brand>> =>
  callAdminApi(
    {
      method: 'DELETE',
      path: picturePath(kind),
      query: kind === 'icon' ? { version } : undefined,
      shape: Brand,
    },
    session,
  );
