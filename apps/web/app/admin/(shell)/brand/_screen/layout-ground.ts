import type { BrandLook, LearnerLayout, LearnerThemeId } from '@open-lms/contracts';
import type { CSSProperties } from 'react';
import { hasCompanyLook } from '../../../../_brand/palette';

/** What the sample of the learner pages is drawn from. */
export interface Shown {
  layout: LearnerLayout;
  theme: LearnerThemeId;
  look: BrandLook;
  /** The company's own picture behind the pages. Null: that of the theme. */
  own: string | null;
  standard: string | null;
}

const PAPER = 'var(--paper, #fefbf6)';
// A company's colors bring a veil of their own: see `learnerStyle`.
const PAPER_VEIL = `var(--veil, color-mix(in srgb, ${PAPER} 90%, transparent))`;
const ROOM = 'rgb(var(--tint, 26 24 23))';
const ROOM_VEIL = 'rgb(var(--tint, 10 8 7) / 54%)';

const under = (veil: string, picture: string) => `linear-gradient(${veil}, ${veil}), ${picture}`;

/** Behind the pages, as the frames draw it: see `shell.module.css` of Paper and of the Room. */
export function groundOf({ layout, theme, look, own, standard }: Shown): CSSProperties {
  const isRoom = theme === 'studio';
  const picture = own ?? standard;
  if (layout.ground === 'plain' || picture === null) {
    return { background: isRoom ? ROOM : PAPER };
  }
  const image = `url(${JSON.stringify(picture)}) center`;
  if (isRoom) {
    // Its own photo has nothing over it.
    return { background: own ? under(ROOM_VEIL, `${image} / cover`) : `${image} / cover` };
  }
  return {
    background: under(PAPER_VEIL, own ? `${image} / cover` : `${image} top / 1000px`),
    // Paper mutes what is behind it under the colors of a company.
    ...(hasCompanyLook(look) && { filter: 'grayscale(1) brightness(1.03)' }),
  };
}
