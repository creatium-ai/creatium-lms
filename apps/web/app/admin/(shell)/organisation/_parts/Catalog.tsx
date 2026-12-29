'use client';
import { styled } from '@mui/material/styles';
import type { JobRole, JobRoleList, Skill, SkillList } from '@open-lms/contracts';
import {
  Button,
  ChevronRightIcon,
  EmptyState,
  PlusIcon,
  Spinner,
  type TableColumn,
} from '@open-lms/maker-ui';
import { useRef, useState } from 'react';
import { AdminIcon } from '../../../_ui/AdminIcon';
import { CalmTable, LastFact, Opener, OpenerLink } from '../../../_ui/calm-list';
import { Card } from '../../../_ui/parts';
import { notYetIn } from '../../../../_ui/not-yet-in';
import { usePages } from '../_data/usePages';
import { JobEditor } from './JobRoles';
import { SkillEditor } from './Skills';
import { ListEnd } from './ListEnd';
import { Header, TeamsPage, TeamTabs, TITLES } from './TeamTabs';

type Job = JobRoleList['items'][number];
type Row = Job | SkillList['items'][number];
type View = 'jobs' | 'skills';
const TableCard = styled(Card)(({ theme }) => ({
  paddingInline: 26,
  '& > div': { paddingInline: 0 },
  '& th, & td': { paddingInline: 0 },
  '& td a, & td button': { ...theme.typography.body, fontWeight: 500 },
  '& td': { height: 62 },
  '@media (max-width:700px)': {
    '& thead, & colgroup, &[data-jobs] td:nth-of-type(3) span > span': { display: 'none' },
    paddingInline: 18,
    '& table, & tbody': { display: 'block' },
    '& tbody tr': { display: 'grid', rowGap: 1, padding: '12px 24px 12px 0' },
    '& tbody tr+tr': { borderTop: '1px solid ' + theme.maker.border.default },
    '& tbody td': { padding: 0, height: 'auto', border: 0, minHeight: 0 },
    '& tbody td:not(:first-of-type)': {
      ...theme.typography.bodySm,
      color: theme.maker.text.secondary,
    },
    '& td svg': { position: 'absolute', right: 0, top: 'calc(50% - 8px)' },
  },
}));
export const peopleText = (n: number) => (n === 1 ? '1 person' : n + ' people');
const count = (n: number, word: string) => n + ' ' + word + (n === 1 ? '' : 's');
const arrow = <ChevronRightIcon size={16} />;
function nameColumn(jobs: boolean, rename: (skill: Skill) => void): TableColumn<Row> {
  return {
    key: 'name',
    header: jobs ? 'Job title' : 'Skill',
    width: '60%',
    cell: (row) =>
      'manual' in row ? (
        <OpenerLink href={TITLES + '/' + row.id}>{row.name}</OpenerLink>
      ) : (
        <Opener aria-label={'Rename ' + row.name} onClick={() => rename(row)}>
          {row.name}
        </Opener>
      ),
  };
}
function skillColumns(name: TableColumn<Row>): TableColumn<Row>[] {
  return [
    name,
    {
      key: 'titles',
      header: 'Needed by',
      cell: (row) => 'titleCount' in row && count(row.titleCount, 'job title'),
    },
    {
      key: 'assessments',
      header: 'Checked by',
      cell: (row) => (
        <LastFact>
          {'assessmentCount' in row && count(row.assessmentCount, 'assessment')}
          {arrow}
        </LastFact>
      ),
    },
  ];
}

function columns(jobs: boolean, rename: (skill: Skill) => void): TableColumn<Row>[] {
  const name = nameColumn(jobs, rename);
  if (!jobs) {
    return skillColumns(name);
  }
  return [
    name,
    {
      key: 'skills',
      header: 'Skills needed',
      cell: (row) =>
        'skillCount' in row && (row.skillCount ? count(row.skillCount, 'skill') : 'None yet'),
    },
    {
      key: 'people',
      header: 'People',
      cell: (row) => (
        <LastFact>
          {'peopleCount' in row && <span>{peopleText(row.peopleCount)}</span>}
          {arrow}
        </LastFact>
      ),
    },
  ];
}

function CatalogHead({ view, add }: { view: View; add: () => void }) {
  const jobs = view === 'jobs';
  const description = jobs
    ? 'What each job needs, and who does it.'
    : 'What people can get better at.';
  const action = (
    <Button startIcon={<PlusIcon size={16} />} onClick={add}>
      {jobs ? 'Add job title' : 'Add skill'}
    </Button>
  );
  return (
    <Header
      title="Teams"
      description={description}
      actions={action}
      tabs={<TeamTabs current={view} />}
    />
  );
}
export function Catalog({ view }: { view: View }) {
  const jobs = view === 'jobs';
  const pages = usePages<Row>({ view });
  const [editing, edit] = useState<Skill | null>();
  const [added, setAdded] = useState<Job[]>([]);
  const items = [...added, ...notYetIn<Row>(added, pages.items, (row) => row.id)];
  const close = () => edit(undefined);
  const created = (job: JobRole) => {
    setAdded([{ ...job, skillCount: 0, peopleCount: 0 }, ...added]);
    close();
  };
  const updated = () => {
    close();
    pages.again();
  };
  const list = useRef<HTMLDivElement>(null);
  const label = jobs ? 'Job titles' : 'Skills';
  const name = label.toLowerCase();
  return (
    <TeamsPage>
      <CatalogHead view={view} add={() => edit(null)} />
      <CatalogRows {...{ items, jobs, label, list }} rename={edit} />
      {!items.length && <Empty view={view} name={name} status={pages.status} />}
      <ListEnd pages={{ ...pages, items }} moreLabel={'Show more ' + name} list={list} />
      {jobs && editing !== undefined && <JobEditor job={null} close={close} saved={created} />}
      {!jobs && editing !== undefined && (
        <SkillEditor skill={editing} close={close} saved={updated} />
      )}
    </TeamsPage>
  );
}

const EMPTY = {
  jobs: { icon: 'users', body: 'Add your first job title, then choose the skills it needs.' },
  skills: { icon: 'bars', body: 'Add your first skill, then choose which job titles need it.' },
} as const;

function Empty({ view, name, status }: { view: View; name: string; status: string }) {
  if (status === 'loading') {
    return <Spinner label={'Loading ' + name} />;
  }
  const { icon, body } = EMPTY[view];
  return status === 'loaded' ? (
    <Card>
      <EmptyState icon={<AdminIcon name={icon} />} title={'No ' + name + ' yet'} body={body} />
    </Card>
  ) : null;
}
interface RowsProps {
  items: Row[];
  jobs: boolean;
  label: string;
  list: React.RefObject<HTMLDivElement | null>;
  rename: (skill: Skill) => void;
}
function CatalogRows({ items, jobs, label, list, rename }: RowsProps) {
  if (!items.length) {
    return null;
  }
  return (
    <TableCard ref={list} data-jobs={jobs || undefined}>
      <CalmTable
        caption={label}
        columns={columns(jobs, rename)}
        rows={items}
        minWidth={0}
        getRowId={(row) => row.id}
        getRowLabel={(row) => row.name}
      />
    </TableCard>
  );
}
