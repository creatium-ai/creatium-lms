'use client';

import type { JSX, ReactNode } from 'react';
import { INTRO } from '../_copy/org-tree';
import type { Answer } from '../_data/answer';
import type { UnitPage } from '../_data/unit-page';
import { usePathname } from 'next/navigation';
import { Header, TeamsPage, TeamTabs } from '../_parts/TeamTabs';
import { AddUnit } from '../_unit/AddUnit';
import { UnitLoading } from '../_unit/UnitLoading';
import { Page, Panes } from './styles';
import { TreePanel } from './TreePanel';
import { TreeProvider, useOrgTree } from './TreeProvider';

interface PanelsProps {
  /** Over the list of teams. A chosen unit has a heading of its own. */
  header: ReactNode;
  children: ReactNode;
}

function Panels({ header, children }: PanelsProps): JSX.Element {
  const { selected, opening } = useOrgTree();
  return (
    <Panes data-showing={selected === null ? 'tree' : 'unit'}>
      <div data-part="tree">
        <TeamsPage>
          {header}
          <TreePanel />
        </TeamsPage>
      </div>
      <div data-part="unit">{opening ? <UnitLoading /> : children}</div>
    </Panes>
  );
}

interface OrgScreenProps {
  title: string;
  first: Answer<UnitPage>;
  canManage: boolean;
  /** The chosen unit's page: the route, which the address decides. */
  children: ReactNode;
}

/** The Teams section: the list of divisions and teams, or the page of the one chosen. */
export function OrgScreen({ title, first, canManage, children }: OrgScreenProps): JSX.Element {
  if (usePathname()?.startsWith('/admin/organisation/')) {
    return <>{children}</>;
  }
  return (
    <TreeProvider first={first} canManage={canManage}>
      <Page>
        <Panels
          header={
            <Header
              title={title}
              description={INTRO}
              tabs={canManage && <TeamTabs current="teams" />}
              actions={canManage ? <AddUnit /> : undefined}
            />
          }
        >
          {children}
        </Panels>
      </Page>
    </TreeProvider>
  );
}
