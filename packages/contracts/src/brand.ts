import { z } from 'zod';

/** What a brand picture may be. No SVG: it can carry scripts. */
export const PICTURE_TYPES = ['image/webp', 'image/jpeg', 'image/png'] as const;
export const PictureType = z.enum(PICTURE_TYPES);
export type PictureType = z.infer<typeof PictureType>;

/** The largest picture kept. In base64 it still fits the API's 1 MB limit on a body. */
export const PICTURE_MAX_BYTES = 600 * 1024;
export const ICON_MAX_EDGE = 256;
const BASE64_MAX = Math.ceil(PICTURE_MAX_BYTES / 3) * 4;

/** Every picture an organisation can change, and the last part of its address in the API. */
export const BRAND_PICTURES = {
  logo: 'logo',
  icon: 'icon',
  /** Behind the learner screens. */
  background: 'background',
  /** On the company's own sign-in page. */
  signIn: 'sign-in',
  /** On the banner of the admin home page. */
  adminHome: 'admin-home',
} as const;
export type BrandPictureKind = keyof typeof BRAND_PICTURES;
export const BRAND_PICTURE_KINDS = Object.keys(BRAND_PICTURES) as BrandPictureKind[];

/** Sets one of the organisation's pictures. `data` is the file in base64. */
export const PictureBody = z.strictObject({
  contentType: PictureType,
  data: z.base64().min(1).max(BASE64_MAX),
});
export type PictureBody = z.infer<typeof PictureBody>;

/** `#RRGGBB` and nothing else: these end up in style sheets. */
export const BrandColor = z
  .string()
  .regex(/^#[0-9a-f]{6}$/i, 'must be a color such as #10515A')
  .toUpperCase();

/** The organisation's colors. Every other color of its pages is worked out from these two. */
export const BrandLook = z.strictObject({ mainColor: BrandColor, accentColor: BrandColor });
export type BrandLook = z.infer<typeof BrandLook>;

/** Older clients send both colors. A missing color keeps its current value. */
export const BrandLookChange = BrandLook.partial().refine(
  ({ mainColor, accentColor }) => mainColor !== undefined || accentColor !== undefined,
  'Choose at least one color',
);

/** The looks the learner app can have. The first one is the default. */
export const LEARNER_THEMES = ['atlas', 'paper', 'studio'] as const;
export const LearnerThemeId = z.enum(LEARNER_THEMES);
export type LearnerThemeId = z.infer<typeof LearnerThemeId>;

/** Picks the one theme that every learner of the organization sees. Null: the default again. */
export const LearnerThemeChoice = z.strictObject({ theme: LearnerThemeId.nullable() });
export type LearnerThemeChoice = z.infer<typeof LearnerThemeChoice>;

/** What a company can adjust on its learner screens, whatever their theme. */
export const LearnerLayout = z.strictObject({
  /** Behind every learner screen: the picture, or the color of the theme alone. */
  ground: z.enum(['picture', 'plain']),
  /** The words of a written lesson. */
  text: z.enum(['standard', 'large']),
  /** Between the lines and paragraphs of a written lesson. */
  spacing: z.enum(['standard', 'roomy']),
});
export type LearnerLayout = z.infer<typeof LearnerLayout>;
export const STANDARD_LAYOUT: LearnerLayout = {
  ground: 'picture',
  text: 'standard',
  spacing: 'standard',
};

/** What is left out keeps its value. */
export const LearnerLayoutChange = LearnerLayout.partial().refine(
  (change) => Object.values(change).some((value) => value !== undefined),
  'Choose at least one',
);
export type LearnerLayoutChange = z.infer<typeof LearnerLayoutChange>;

const PictureVersion = z.object({ version: z.uuid() });

/** Whether learners may see the desktop downloads page. */
export const DesktopChoice = z.strictObject({ visible: z.boolean() });

/** The only choice is which settings page to open. The API supplies both addresses. */
export const DesktopLinkChoice = z.strictObject({ admin: z.boolean() });
export const DesktopLinkAccess = z.object({ admin: z.boolean(), learner: z.boolean() });
export const DesktopLinkResult = z.object({ sent: z.boolean() });

/** How the organisation looks. `version` is new each time a picture changes. */
export const Brand = z.object({
  desktopApp: z.literal(true).optional(),
  /** Null: nobody has named it yet. */
  name: z.string().nullable().default(null),
  /** Null: never chosen, so the standard look. */
  look: BrandLook.nullable(),
  /** Null: the name is written out. */
  logo: PictureVersion.nullable(),
  /** Null uses the company logo or the installation icon. */
  icon: PictureVersion.nullable().default(null),
  /** Null: the learner theme's own picture. */
  background: PictureVersion.nullable(),
  /** Null: the standard photo, as for the next one. */
  signIn: PictureVersion.nullable(),
  adminHome: PictureVersion.nullable(),
  /** Null: never chosen, or one that is not known here, such as a theme that was taken out. */
  theme: LearnerThemeId.nullable().catch(null),
  /** Left out: the standard one. */
  layout: LearnerLayout.optional().catch(undefined),
});
export type Brand = z.infer<typeof Brand>;

export const BrandPicture = PictureVersion.extend({
  contentType: PictureType,
  data: z.base64(),
});
export type BrandPicture = z.infer<typeof BrandPicture>;
