'use client';

import type { OrgUnit } from '@open-lms/contracts';
import {
  AlertIcon,
  ChevronLeftIcon,
  Button,
  EmptyState,
  InlineCode,
  Notice,
  PageHeader,
} from '@open-lms/maker-ui';
import { useEffect, useRef, type JSX, type ReactNode } from 'react';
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
import { useOrgTree } from '../_tree/TreeProvider';
import { AddUnit } from './AddUnit';
import { DeleteUnit } from './DeleteUnit';
import type { UnitView } from './load';
import { ManagersSection } from './ManagersSection';
import { MoveUnit } from './MoveUnit';
import { PeopleSection } from './PeopleSection';
import { RenameUnit } from './RenameUnit';
import { Actions, Back, CardTop, UnitParts, UnitTop } from './styles';

interface FactsProps {
  unit: OrgUnit;
  /** Whether the page lists someone who manages the unit. */
  managed: boolean;
}

function Changes({ unit, managed }: FactsProps): JSX.Element {
  return (
    <Actions>
      <AddUnit parent={unit} />
      {unit.source === BY_HAND ? (
        <>
          <RenameUnit unit={unit} />
          <MoveUnit unit={unit} />
          <DeleteUnit unit={unit} managed={managed} />
        </>
      ) : null}
    </Actions>
  );
}

/** What the unit is, where it sits and what is in it, as one line. */
const factsOf = (unit: OrgUnit): string =>
  [
    `${KIND_LABELS[unit.kind]}, ${unit.path.length === 0 ? 'at the top' : `in ${placeOf(unit)}`}`,
    `${peopleCount(unit.memberCount)} in it, ${unitCount(unit.childCount)} under it`,
  ].join('. ');

function UnitFacts({ unit, managed }: FactsProps): JSX.Element {
  const { canManage } = useOrgTree();
  return (
    <PageStack as="section" aria-label={unit.name}>
      <UnitTop>
        <PageHeader title={unit.name} />
        <p>{factsOf(unit)}.</p>
        {canManage ? <Changes unit={unit} managed={managed} /> : null}
      </UnitTop>
      {canManage && unit.source !== BY_HAND ? (
        <Notice tone="info">{syncedCopy(unit)}</Notice>
      ) : null}
    </PageStack>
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

type Managers = Extract<UnitView, { kind: 'unit' }>['managers'];
const anyIn = (managers: Managers): boolean =>
  managers?.ok === true && managers.data.items.length > 0;

interface UnitCardProps {
  view: UnitView;
  /** Whether the viewer may open a person's own page. */
  seesPeople: boolean;
  /** Whether the viewer may place people in a unit and remove them. */
  managesPeople: boolean;
}

/** The page of the chosen unit: where it sits, what can be changed, its people and who manages it. */
export function UnitCard({ view, seesPeople, managesPeople }: UnitCardProps): JSX.Element {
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
  const { unit, members, managers } = view;
  return (
    <CardFrame shown={unit.id} label={unit.name}>
      <UnitFacts key={`facts ${unit.id}`} unit={unit} managed={anyIn(managers)} />
      <UnitParts data-managers={managers !== null}>
        <PeopleSection
          key={`people ${unit.id}`}
          unit={unit}
          first={members}
          linked={seesPeople}
          canManage={managesPeople}
        />
        {managers ? (
          <ManagersSection
            key={`managers ${unit.id}`}
            unit={unit}
            first={managers}
            linked={seesPeople}
          />
        ) : null}
      </UnitParts>
    </CardFrame>
  );
}
