import { styled } from '@mui/material/styles';
import { makerTokens as t } from '@open-lms/maker-ui';

const { space, corner, typography: type } = t;
const wide = '@media (width >= 700px)';
const panel = `var(--panel, ${t.surface.action})`;

export const Page = styled('div')({
  width: 'min(100%, 1180px)',
  display: 'grid',
  gap: space.xl,
  overflowWrap: 'anywhere',
  '[data-company-look] &': {
    '--panel': 'var(--teal)',
    '--action': 'var(--gold-on-teal)',
    '--action-ink': 'var(--on-gold-on-teal)',
    '--tile': 'var(--cream)',
  },
  '& > header': {
    display: 'grid',
    gridTemplateColumns: 'minmax(0, 1fr)',
    overflow: 'hidden',
    background: panel,
    color: t.text.onAction,
    borderRadius: corner.container,
    [wide]: { gridTemplateColumns: '1fr 1fr', minHeight: 330 },
  },
  '& header > div': {
    alignSelf: 'center',
    padding: space.lg,
    [wide]: { padding: 'clamp(24px, 3.1vw, 44px)' },
  },
  '& header h2': {
    ...type.pageTitle,
    fontSize: 28,
    [wide]: { fontSize: type.pageTitle.fontSize },
  },
  '& header p': {
    ...type.body,
    whiteSpace: 'pre-line',
    marginTop: space.xs,
    color: t.surface.selectedSubtle,
    [wide]: { fontSize: type.cardTitle.fontSize },
  },
  '& header :is(a,button)': {
    ...type.buttonLg,
    marginTop: space.lg,
    width: '100%',
    minHeight: t.controlHeight.lg,
    borderRadius: corner.controlLg,
    paddingInline: t.controlPaddingX.lg,
    color: `var(--action-ink, ${t.text.primary})`,
    background: `var(--action, ${t.gold['200']})`,
    [wide]: { width: 'fit-content', display: 'flex' },
    '&:hover': { filter: 'brightness(1.05)' },
    '&:focus-visible': { outlineColor: t.text.onAction },
  },
  '& figure': {
    position: 'relative',
    margin: 0,
    gridRow: 1,
    aspectRatio: '354 / 210',
    [wide]: { gridArea: '1 / 2', aspectRatio: 'auto' },
  },
  '& figure > *': {
    position: 'absolute',
    inset: 0,
    width: '100%',
    height: '100%',
    objectFit: 'cover',
    objectPosition: '50% 30%',
  },
  '[data-picture="own"] & figure:has(img)': {
    background: 'var(--picture) center / cover',
    '& img': { display: 'none' },
  },
  '& section > b': { ...type.sectionTitle, color: panel },
  '& section > div': {
    width: '100%',
    gridTemplateColumns: 'auto minmax(0, 1fr)',
    justifyItems: 'start',
    textAlign: 'left',
    gap: 0,
    columnGap: space.md,
    padding: space.md,
    borderRadius: corner.container,
    borderColor: t.border.default,
    background: t.surface.actionSecondary,
    [wide]: { padding: space.lg },
  },
  '& section span': {
    gridRow: 'span 2',
    alignSelf: 'center',
    margin: 0,
    width: t.controlHeight.lg,
    height: t.controlHeight.lg,
    borderRadius: corner.controlLg,
    color: panel,
    background: `var(--tile, ${t.surface.selectedSubtle})`,
  },
  '& section h2': {
    ...type.body,
    fontWeight: type.cardTitle.fontWeight,
    alignSelf: 'end',
    color: t.text.primary,
  },
  '& section p': { ...type.bodySm, textWrap: 'wrap', color: t.text.secondary },
});
