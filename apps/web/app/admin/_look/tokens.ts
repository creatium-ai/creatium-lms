/*
 * The admin's colors and sizes, over Maker's. Only colors the brand page can repaint are used here:
 * teal, gold, paper and ink (see `_brand/recolor.ts`).
 */
const TEAL = '#10454B';
const TEAL_MID = '#1C6469';
const CARD = '#FFFBF5';
const LINE = '#EADFCD';

const type = (fontSize: number, lineHeight: number, letterSpacing = 0) => ({
  fontSize: `${fontSize}px`,
  lineHeight,
  letterSpacing: `${letterSpacing}em`,
});

const TITLE = type(34, 1.12, -0.04);
const SECTION = type(20, 1.25, -0.025);
const CARD_TITLE = type(16, 1.35, -0.015);
const BODY = type(15, 1.5);
const SMALL = type(14, 1.45);

/** One step smaller than Maker, with the room given to the space around the words. */
export const typography = {
  pageTitle: TITLE,
  sectionTitle: SECTION,
  sectionHeader: type(17, 1.3, -0.02),
  cardTitle: CARD_TITLE,
  bodyLg: BODY,
  body: BODY,
  bodySm: SMALL,
  fieldValue: BODY,
  // Labels are said, not shouted: no capitals anywhere.
  eyebrow: { ...SMALL, fontWeight: 500, textTransform: 'none' },
  heading1: SECTION,
  heading2: CARD_TITLE,
  h2: TITLE,
  h3: SECTION,
  h5: CARD_TITLE,
  body1: BODY,
  body2: SMALL,
};

export const maker = {
  surface: {
    page: '#FCF5EA',
    card: CARD,
    overlay: '#FFFCF7',
    action: TEAL,
    actionHover: TEAL_MID,
    selected: TEAL,
    scrim: 'rgba(16, 69, 75, 0.36)',
  },
  text: { link: TEAL },
  border: { default: LINE, input: '#C4B59B', selected: TEAL, focused: TEAL },
  rail: {
    bg: TEAL,
    raisedShadow: 'none',
    tile: 'rgba(253, 251, 247, 0)',
    tileSelected: '#F3D28B',
    tileSelectedHover: '#F6DC9F',
    tileSelectedShadow: 'none',
  },
  input: { radius: { input: 10 } },
  shadows: { overlay: 'none' },
  additive: {
    card: {
      // Warm glass in the paper's own color: the page's picture shows through, and words read well.
      surface:
        'linear-gradient(140deg, rgba(255, 251, 243, 0.72), rgba(255, 246, 229, 0.42) 55%, rgba(255, 249, 238, 0.58))',
      surfaceHover: '#FFFCF5',
      edge: 'rgba(234, 217, 186, 0.6)',
      edgeHover: '#D9C9AC',
      corner: 16,
    },
    overlay: { dialogWidth: { md: 460 }, askWidth: 400 },
    shell: { railWidth: 88, railItemWidth: 72, wide: { titleSize: 34, titleLine: 1.12, gap: 40 } },
  },
};

export const palette = {
  primary: { main: TEAL, light: TEAL_MID },
  background: { default: '#FCF5EA', paper: CARD },
};
