import { WINDOW_HEIGHT, type MakerSkin } from '@open-lms/maker-ui';

/** Leaves out the buttons with light words on a color of their own. */
const NOT_FILLED = ':not([data-variant="primary"]):not([data-variant="danger"])';

/** Lists, pop-ups and messages. */
export const surfaceSkin: MakerSkin = {
  table: ({ maker }) => ({
    background: maker.surface.card,
    borderColor: maker.additive.card.edge,
    borderRadius: maker.additive.card.corner,
    paddingInline: 8,
  }),
  tableHead: ({ maker }) => ({ height: 46, background: maker.surface.card }),
  tableCell: ({ maker }) => ({
    height: 64,
    '&[data-pinned="true"]': { background: maker.surface.card },
  }),
  avatar: ({ maker }) => ({
    '&&&': { background: maker.scale.gold['100'], color: maker.scale.gold['800'] },
  }),
  meter: ({ maker }) => ({
    height: 5,
    background: maker.border.default,
    '& > i': { background: maker.scale.gold['400'] },
  }),
  rowTile: () => ({ borderRadius: 12 }),
  sectionCardTitle: ({ maker }) => ({ color: maker.scale.teal['700'] }),
  lozenge: ({ typography }) => ({
    ...typography.caption,
    height: 26,
    padding: '0 12px',
    borderRadius: 999,
    fontWeight: 500,
    lineHeight: 1,
    letterSpacing: 0,
    textTransform: 'none',
    boxShadow: 'none',
    border: 0,
  }),
  notice: () => ({
    alignItems: 'center',
    padding: '16px 20px',
    borderRadius: 20,
    '&::before': { display: 'none' },
  }),
  empty: () => ({ padding: '64px 20px' }),
  emptyIcon: ({ maker }) => ({
    width: 48,
    height: 48,
    marginBottom: 10,
    borderRadius: 999,
    background: maker.scale.gold['100'],
    color: maker.scale.gold['800'],
  }),
  emptyTitle: ({ maker, typography }) => ({
    ...typography.sectionTitle,
    color: maker.scale.teal['700'],
  }),
  scrim: () => ({ backdropFilter: 'blur(4px)' }),
  dialog: ({ maker, breakpoints }) => ({
    padding: 32,
    gap: 24,
    borderRadius: 28,
    '&[data-dividers]': { padding: 0, gap: 0 },
    [breakpoints.down('sm')]: {
      padding: `22px 20px max(20px, env(safe-area-inset-bottom))`,
      // The forms too: as tall as they need, with a strip of the page left above them.
      '[data-phone="full"] > &': {
        alignSelf: 'end',
        height: 'auto',
        maxHeight: `calc(${WINDOW_HEIGHT} - 32px)`,
        '&[data-dividers] > :first-child': { paddingTop: 30 },
      },
      '[data-phone] > &': {
        paddingTop: 34,
        '&[data-dividers]': { paddingTop: 0 },
        borderRadius: '26px 26px 0 0',
        '&::before': {
          content: '""',
          position: 'absolute',
          top: 11,
          left: 'calc(50% - 19px)',
          width: 38,
          height: 4,
          borderRadius: 9,
          background: maker.border.default,
        },
      },
    },
  }),
  overlayTitle: ({ maker, typography, breakpoints }) => ({
    ...typography.sectionTitle,
    fontSize: 24,
    letterSpacing: '-0.03em',
    color: maker.scale.teal['700'],
    [breakpoints.down('sm')]: { fontSize: 22 },
  }),
  dialogFoot: ({ maker, breakpoints }) => ({
    // The way out is a button too, with a line around it. A main button can come first as well,
    // and keeps its own colors.
    [`&& > button:first-of-type:not(:last-of-type)${NOT_FILLED}`]: {
      paddingInline: 20,
      border: `1px solid ${maker.border.default}`,
      background: maker.surface.card,
    },
    [breakpoints.down('sm')]: {
      '&& > *': { minHeight: 48, borderRadius: 12 },
      '[data-phone="full"] && > *': { flex: '1 1 0' },
    },
  }),
};
