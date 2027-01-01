'use client';

import type { OrgUnit } from '@open-lms/contracts';
import {
  AlertIcon,
  ChevronLeftIcon,
  Button,
  EmptyState,
  InlineCode,
  PageHeader,
} from '@open-lms/maker-ui';
import { useEffect, useRef, useState, type JSX, type ReactNode } from 'react';
import { GiveEveryone } from '../../courses/_give/GiveEveryone';
import { Card, PageStack, VisuallyHidden } from '../../../_ui/parts';
import { RetryButton } from '../../../_ui/StateActions';
import { BY_HAND } from '../_actions/rules';
import { syncedCopy } from '../_copy/changes';
import {
  BACK,
  CHOOSE,
  KIND_LABELS,
  peopleCount,
  TEAMS,
  placeOf,
  problemCopy,
  unitCount,
} from '../_copy/org-tree';
import { MemberNote } from '../_parts/MemberNote';
import { useOrgTree } from '../_tree/TreeProvider';
import { AddMember } from './AddMember';
import type { UnitView } from './load';
import { ManagersSection } from './ManagersSection';
import { PeopleSection } from './PeopleSection';
import { TeamsInside } from './TeamsInside';
import { Actions, Back, CardTop, UnitTop } from './styles';
import { UnitMenu } from './UnitMenu';
import { usePeople } from './usePeople';

/** What is in the team and where it sits, as one line. Nothing is said of what is not there. */
const factsOf = (unit: OrgUnit): string =>
  [
    unit.kind === 'division' ? KIND_LABELS.division : null,
    peopleCount(unit.memberCount),
    unit.childCount === 0 ? null : `${unitCount(unit.childCount)} inside`,
    unit.path.length === 0 ? null : `In ${placeOf(unit)}`,
    unit.source === BY_HAND ? null : syncedCopy(unit),
  ]
    .filter((fact) => fact !== null)
    .join(' · ');

type Managers = Extract<UnitView, { kind: 'unit' }>['managers'];
const anyIn = (managers: Managers): boolean =>
  managers?.ok === true && managers.data.items.length > 0;

interface OpenUnitProps {
  view: Extract<UnitView, { kind: 'unit' }>;
  /** Whether the viewer may open a person's own page. */
  seesPeople: boolean;
  /** Whether the viewer may place people in a unit and remove them. */
  managesPeople: boolean;
  /** Whether the viewer may give people courses. */
  givesCourses?: boolean;
}

/** The team's name with its main button, then who manages it, the teams inside and its people. */
function OpenUnit(props: OpenUnitProps): JSX.Element {
  const { view, seesPeople, managesPeople, givesCourses = false } = props;
  const { unit, managers, inside } = view;
  const { canManage } = useOrgTree();
  const people = usePeople(unit, view.members);
  const [adding, setAdding] = useState(false);
  return (
    <>
      <UnitTop aria-label={unit.name}>
        <PageHeader title={unit.name} />
        <p>{factsOf(unit)}</p>
        <Actions>
          {managesPeople ? (
            <AddMember unit={unit} changes={people.changes} open={adding} onOpen={setAdding} />
          ) : null}
          {givesCourses && (unit.memberCount > 0 || people.below) ? (
            <GiveEveryone from={{ kind: 'team', id: unit.id, below: people.below }} />
          ) : null}
          {canManage ? <UnitMenu unit={unit} managed={anyIn(managers)} /> : null}
        </Actions>
      </UnitTop>
      {adding ? null : <MemberNote changes={people.changes} />}
      {managers ? <ManagersSection unit={unit} first={managers} linked={seesPeople} /> : null}
      {unit.childCount === 0 ? null : <TeamsInside unit={unit} first={inside} />}
      <PeopleSection unit={unit} people={people} linked={seesPeople} canManage={managesPeople} />
    </>
  );
}

function Problem({ view }: { view: Extract<UnitView, { kind: 'problem' }> }): JSX.Element {
  const { title, body } = problemCopy(view.problem);
  return (
    <Card>
      <VisuallyHidden as="h1">{TEAMS}</VisuallyHidden>
      <EmptyState
        icon={<AlertIcon />}
        title={title}
        body={body}
        action={
          <>
            {view.requestId === null ? null : <InlineCode size="md">{view.requestId}</InlineCode>}
            {view.problem === 'not_found' ? null : <RetryButton />}
          </>
        }
      />
    </Card>
  );
}

interface CardFrameProps {
  /** What the page is about; a new value is a new page. */
  shown: string;
  label: string;
  children: ReactNode;
}

/** The way back to the list, whose place this page takes, over what was opened. */
function CardFrame({ shown, label, children }: CardFrameProps): JSX.Element {
  const { select, focusTree } = useOrgTree();
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => {
    top.current?.focus();
  }, [shown]);
  return (
    <CardTop ref={top} role="group" aria-label={label} tabIndex={-1}>
      <PageStack>
        <Back>
          <Button
            variant="tertiary"
            size="sm"
            startIcon={<ChevronLeftIcon />}
            onClick={() => {
              select(null);
              focusTree();
            }}
          >
            {BACK}
          </Button>
        </Back>
        {children}
      </PageStack>
    </CardTop>
  );
}

interface UnitCardProps extends Omit<OpenUnitProps, 'view'> {
  view: UnitView;
}

/** The page of the chosen unit: where it sits, what can be changed, its people and who manages it. */
export function UnitCard({ view, ...may }: UnitCardProps): JSX.Element {
  if (view.kind === 'none') {
    return (
      <Card>
        <EmptyState title={CHOOSE.title} body={CHOOSE.body} />
      </Card>
    );
  }
  if (view.kind === 'problem') {
    return (
      <CardFrame shown={view.problem} label={problemCopy(view.problem).title}>
        <Problem view={view} />
      </CardFrame>
    );
  }
  const { unit } = view;
  return (
    <CardFrame shown={unit.id} label={unit.name}>
      <OpenUnit key={unit.id} view={view} {...may} />
    </CardFrame>
  );
}
