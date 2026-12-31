'use client';
import { styled } from '@mui/material/styles';
import { PageHeader } from '@open-lms/maker-ui';
import { LinkTabs } from '../../../_ui/LinkTabs';
import { PageStack } from '../../../_ui/parts';

export const TeamsPage = styled(PageStack)({ gap: 24 });
export const TITLES = '/admin/organisation/job-titles';
const tabs = [
  { key: 'teams', label: 'Teams', path: '/admin/organisation' },
  { key: 'jobs', label: 'Job titles', path: TITLES },
  { key: 'skills', label: 'Skills', path: '/admin/organisation/skills' },
];
const strip = '@media (max-width: 700px)';
const Bar = styled('div')({
  [strip]: {
    '& [role="tablist"]': { display: 'flex', width: '100%' },
    '&& [role="tablist"] > [role="tab"]': {
      flex: '1 1 0',
      paddingInline: 0,
      minHeight: 44,
      height: 44,
    },
  },
});
export function TeamTabs({ current }: { current: 'teams' | 'jobs' | 'skills' }) {
  return (
    <Bar>
      <LinkTabs label="Teams" current={current} tabs={tabs} />
    </Bar>
  );
}
export const Header = styled(PageHeader)(({ theme }) => ({
  '& [data-page-title]': { color: theme.maker.scale.teal['700'] },
  [theme.breakpoints.down('md')]: {
    '& > div:has([data-page-title])': { alignItems: 'center', gap: 10 },
    '& > div > div:has([data-page-title])': { flex: '1 1 0', '& p': { display: 'none' } },
    '& > div:has([data-page-title]) > div:last-child:not(:first-of-type)': { flex: 'none' },
    '& [data-page-title]': { fontSize: 28 },
    '&&& button > span > svg, &&& button > svg': { display: 'block' },
    '&&& > div > div > button': { minHeight: 44, height: 44 },
  },
}));
