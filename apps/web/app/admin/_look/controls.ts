import type { CSSObject, Theme } from '@mui/material/styles';
import type { MakerSkin } from '@open-lms/maker-ui';
import { WARNING } from '../../_brand/warning';

const CONTROL_CORNER = 10;
const LIVE = '&:hover:not(:disabled, [aria-disabled="true"], [aria-busy="true"])';
const HEIGHT = { sm: 34, md: 40, lg: 48 } as const;
const SIDES = { sm: 14, md: 20, lg: 24 } as const;
/** A larger button has slightly rounder corners. */
const CORNER = { sm: 8, md: 10, lg: 12 } as const;

function main({ maker }: Theme): CSSObject {
  const { action } = maker.surface;
  return {
    backgroundImage: 'none',
    borderColor: 'transparent',
    [LIVE]: { backgroundColor: maker.surface.actionHover, backgroundImage: 'none' },
    '&:active': { backgroundColor: action, backgroundImage: 'none', boxShadow: 'none' },
  };
}

function quiet({ maker }: Theme): CSSObject {
  return {
    backgroundColor: maker.surface.card,
    backgroundImage: 'none',
    borderColor: '#DCCFB8',
    color: maker.scale.teal['700'],
    [LIVE]: { backgroundColor: maker.scale.paper.white, backgroundImage: 'none' },
  };
}

// What cannot be taken back is brown, not red: a warning without the alarm.
function warn(): CSSObject {
  return {
    backgroundColor: WARNING.strong,
    backgroundImage: 'none',
    borderColor: 'transparent',
    [LIVE]: { backgroundColor: WARNING.words, backgroundImage: 'none' },
    '&:active': { backgroundColor: WARNING.strong, backgroundImage: 'none', boxShadow: 'none' },
  };
}

const PAINT: Record<string, (theme: Theme) => CSSObject> = {
  primary: main,
  secondary: quiet,
  danger: warn,
};
const OFF = '&:disabled, &[aria-disabled="true"]:not([aria-busy="true"])';

const isSize = (size: unknown): size is keyof typeof HEIGHT => String(size) in HEIGHT;

const button: MakerSkin['button'] = (theme, { variant, size }) => {
  const paint = PAINT[String(variant)]?.(theme) ?? {};
  const key = isSize(size) ? size : 'md';
  const { surface, text } = theme.maker;
  return {
    ...paint,
    height: HEIGHT[key],
    borderRadius: CORNER[key],
    ...(variant === 'tertiary' ? {} : { paddingInline: SIDES[key] }),
    [OFF]: {
      backgroundColor: variant === 'tertiary' ? 'transparent' : surface.disabled,
      borderColor: 'transparent',
      color: text.disabled,
    },
  };
};

/** One soft track with the chosen tab as a plate on it, at any number of tabs that fits. */
const tabs: MakerSkin['tabs'] = ({ maker, breakpoints }) => ({
  width: 'fit-content',
  gap: 2,
  margin: 0,
  padding: 4,
  maxWidth: '100%',
  borderRadius: CONTROL_CORNER,
  background: `color-mix(in srgb, ${maker.scale.teal['700']} 7%, transparent)`,
  // Few enough to share a phone's width do; more than that scroll.
  [breakpoints.down('sm')]: {
    width: '100%',
    '&& > *': { flex: '1 0 auto', justifyContent: 'center' },
  },
  '&[data-variant="segmented"]': {
    width: 'auto',
    borderRadius: CONTROL_CORNER,
    background: `color-mix(in srgb, ${maker.scale.teal['700']} 7%, transparent)`,
  },
});

const tab: MakerSkin['tab'] = ({ maker, typography }) => {
  const chosen = {
    background: maker.surface.overlay,
    boxShadow: 'none',
    color: maker.scale.teal['700'],
    fontWeight: 600,
  };
  return {
    ...typography.bodySm,
    fontWeight: 500,
    height: 34,
    borderRadius: CONTROL_CORNER,
    padding: '0 16px',
    background: 'transparent',
    boxShadow: 'none',
    color: maker.text.secondary,
    '&:hover': { background: 'transparent', color: maker.scale.teal['700'] },
    '&[aria-selected="true"]': { ...chosen, paddingLeft: '16px' },
    // The area a finger may miss by grows up and down only, or it would make the track scroll.
    '@media (pointer: coarse)': { '&::after': { insetInline: 0 } },
    // The check beside the chosen one: the plate already says it.
    '&[aria-selected="true"] > svg': { display: 'none' },
    '&[aria-disabled="true"]': { background: 'transparent' },
    '[data-variant="segmented"] > &': {
      borderRadius: CONTROL_CORNER,
      height: 'auto',
      minHeight: 34,
    },
    '[data-variant="segmented"] > &[aria-selected="true"]': chosen,
  };
};

/** Where the text of every field starts, so that fields under each other line up. */
const TEXT_START = 16;

export const controlSkin: MakerSkin = {
  button,
  tabs,
  tab,
  toggle: () => ({ gap: 6, padding: 0, border: 0, borderRadius: 0, background: 'none' }),
  toggleOption: ({ maker }) => ({
    minHeight: 36,
    padding: '0 15px',
    border: `1px solid ${maker.border.default}`,
    borderRadius: CONTROL_CORNER,
    background: maker.surface.card,
    '&[aria-pressed="true"]': { borderColor: 'transparent', fontWeight: 600 },
  }),
  field: () => ({ borderRadius: CONTROL_CORNER, paddingInline: TEXT_START }),
  select: () => ({ borderRadius: CONTROL_CORNER, paddingInline: `${TEXT_START}px 12px` }),
  textArea: () => ({ paddingInlineStart: TEXT_START }),
};
