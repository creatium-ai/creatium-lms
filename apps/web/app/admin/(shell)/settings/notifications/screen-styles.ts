import { styled } from '@mui/material/styles';
import { Card } from '../../../_ui/parts';
import { Stack } from './styles';

const phone = '@media (max-width: 599px)';
const grid = 'grid';
const flex = 'flex';
const center = 'center';
const block = 'block';
const column = 'minmax(0,1fr)';
const box = styled('div');
export const Screen = styled(Stack)({
  gap: 32,
  '& > :first-child': { gap: 0 },
  '& h1': { minHeight: 48, display: flex, alignItems: center },
  '&[data-result] h1': { fontSize: 32 },
  '& a': { marginBlock: 0 },
  '& button': { minHeight: 44 },
  overflowWrap: 'anywhere',
});

export const Toolbar = box({
  display: grid,
  gridTemplateColumns: 'minmax(160px,1fr) minmax(98px,auto) minmax(111px,auto) minmax(123px,auto)',
  gap: 10,
  marginBottom: 20,
  '& > *': { minWidth: 0 },
  '& [role="combobox"]': { fontSize: 15, borderRadius: 10, minHeight: 44 },
  '@media (max-width: 799px)': {
    gridTemplateColumns: 'repeat(3,minmax(0,1fr))',
    '& > :first-child': { gridColumn: '1/-1' },
  },
  '@media (max-width: 460px)': { gridTemplateColumns: column },
});

const Panel = styled(Card)(({ theme: { maker } }) => ({
  borderRadius: 22,
  paddingInline: 30,
  color: maker.scale.teal[800],
  fontSize: 16,
  fontWeight: 500,
  '& > div + div, & > label + label': { borderTop: `1px solid ${maker.border.default}` },
  [phone]: { paddingInline: 14 },
}));
export const PeopleList = styled(Panel)(({ theme: { maker } }) => ({
  paddingBlock: 4,
  '& label': { display: flex, alignItems: center, minHeight: 64, gap: 16, cursor: 'pointer' },
  '& input': { width: 20, height: 20, margin: 0, flex: 'none', accentColor: maker.surface.action },
  '& span': { flex: 1 },
  '& small': { display: block, fontSize: 15, fontWeight: 400, color: maker.text.secondary },
  '& label > small': { maxWidth: '42%' },
}));
export const ChosenList = box({
  fontSize: 15,
  '& ul': { margin: 0, padding: 0 },
  '& li': { display: flex, alignItems: center, justifyContent: 'space-between', gap: 8 },
  '& button': { flexShrink: 0 },
});
export const Metrics = box({
  display: grid,
  gridTemplateColumns: 'repeat(auto-fit,minmax(min(200px,100%),1fr))',
  gap: 16,
});
export const Stat = styled(Card)(({ theme: { maker } }) => ({
  borderRadius: 22,
  padding: '24px 26px',
  fontSize: 15,
  color: maker.text.secondary,
  lineHeight: 1.2,
  '& strong': {
    display: block,
    fontSize: 34,
    fontWeight: 500,
    letterSpacing: '-.04em',
    marginBottom: 4,
    color: maker.scale.teal[800],
  },
}));
export const Report = box({ display: grid, gap: 16, gridTemplateColumns: column });
export const Teams = styled(Panel)(({ theme: { maker } }) => ({
  paddingBlock: 8,
  '& > div': {
    display: grid,
    gridTemplateColumns: '150px minmax(0,1fr) 48px',
    gap: 20,
    alignItems: center,
    minHeight: 60,
    [phone]: { gridTemplateColumns: '35% minmax(0,1fr) 44px', gap: 8 },
  },
  '& small': { textAlign: 'right', fontSize: 15, fontWeight: 400, color: maker.text.secondary },
  '& i': { height: 8, borderRadius: 4, background: maker.surface.actionSecondaryHover },
  '& b': { display: block, height: '100%', background: maker.surface.action, borderRadius: 4 },
}));
export const Reminder = styled(Panel)({
  display: flex,
  alignItems: center,
  flexWrap: 'wrap',
  gap: 12,
  minHeight: 84,
  fontSize: 17,
  paddingBlock: 12,
  '& span:first-of-type': { flex: 1 },
});
