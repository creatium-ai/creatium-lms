import type { MakerSkin } from '@open-lms/maker-ui';

/** A page's heading and the cards with a picture. A phone draws the cards as rows of one list. */
export const pageSkin: MakerSkin = {
  pageHeader: ({ breakpoints }) => ({ gap: 24, [breakpoints.down('md')]: { gap: 18 } }),
  pageHead: ({ breakpoints }) => ({
    alignItems: 'center',
    [breakpoints.down('md')]: { gap: 12 },
  }),
  pageText: ({ breakpoints }) => ({ [breakpoints.down('md')]: { flex: '1 1 auto' } }),
  pageTitle: ({ breakpoints }) => ({
    [breakpoints.down('md')]: { fontSize: 24, lineHeight: 1.2, letterSpacing: '-0.03em' },
  }),
  // A phone says what a page is for with its title alone. Only facts stay: see `Fact`.
  pageLead: ({ typography, breakpoints }) => ({
    ...typography.body,
    marginTop: 8,
    [breakpoints.down('md')]: { '&:not(:has([data-fact]))': { display: 'none' } },
  }),
  // On the title's own line for as long as both fit there.
  pageActions: ({ breakpoints }) => ({
    [breakpoints.down('md')]: {
      flex: '0 1 auto',
      gap: 8,
      '&& > button': {
        flex: '0 0 auto',
        minHeight: 40,
        height: 40,
        padding: '0 16px',
        borderRadius: 999,
      },
      '& > button > svg, & > button > span > svg': { display: 'none' },
    },
  }),
  mediaCard: ({ maker, breakpoints }) => ({
    borderColor: maker.additive.card.edge,
    borderRadius: '22px',
    backgroundColor: maker.surface.card,
    [breakpoints.down('sm')]: {
      border: 0,
      borderRadius: 0,
      background: 'none',
      backgroundColor: 'transparent',
    },
  }),
  mediaInner: ({ breakpoints }) => ({
    padding: '10px 10px 16px',
    [breakpoints.down('sm')]: {
      gridTemplateColumns: '72px minmax(0, 1fr)',
      gridTemplateRows: 'auto auto',
      gridRow: 'auto',
      columnGap: '16px',
      alignContent: 'center',
      height: 'auto',
      padding: '14px 0',
    },
  }),
  mediaPicture: ({ breakpoints }) => ({
    aspectRatio: '16 / 9',
    borderRadius: '14px',
    [breakpoints.down('sm')]: {
      gridRow: '1 / span 2',
      alignSelf: 'center',
      width: 72,
      height: 54,
      borderRadius: '12px',
    },
  }),
  mediaName: ({ maker, breakpoints }) => ({
    margin: '14px 10px 4px',
    color: maker.scale.teal['700'],
    [breakpoints.down('sm')]: { margin: 0, alignSelf: 'end', fontSize: 15 },
  }),
  mediaFoot: ({ breakpoints }) => ({
    margin: '0 10px',
    padding: 0,
    border: 0,
    [breakpoints.down('sm')]: { margin: '2px 0 0', gap: 2 },
  }),
  mediaRow: () => ({ justifyContent: 'flex-start', gap: '2px 6px' }),
  mediaLabel: ({ typography, maker }) => ({
    ...typography.bodySm,
    color: maker.text.secondary,
    textTransform: 'none',
    '& + span::before': { content: '"·"', marginInlineEnd: 6 },
  }),
  mediaBar: ({ maker }) => ({
    marginTop: 8,
    background: maker.border.default,
    '& > i': { background: maker.scale.gold['400'] },
  }),
};
