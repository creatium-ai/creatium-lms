'use client';

import type { Person } from '@open-lms/contracts';
import { EmptyState, Notice, PageHeader, SearchIcon } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import { ActionLink, Card, PageStack } from '../../../_ui/parts';
import { PEOPLE_TITLE } from '../_copy/people';
import { READ_ONLY, REASON_COPY, STALE } from '../_copy/reasons';
import { ProblemCard } from '../_list/ListProblem';
import { InviteSection } from '../_invite/InviteSection';
import { useInviteActions } from '../_invite/useInviteActions';
import { PEOPLE_PATH } from '../_list/list-state';
import { BackTo } from './BackTo';
import { CoursesSection } from './CoursesSection';
import { DetailsSection } from './DetailsSection';
import * as L from './layout';
import type { OwnFieldsView } from './load-own-fields';
import type { PersonView } from './load';
import type { PersonCoursesView } from './person-courses';
import type { PersonGroupsView } from './person-groups';
import {
  abilitiesFor,
  canChangeInvite,
  cannotBeGiven,
  isWaiting,
  type Abilities,
  type Viewer,
} from './rules';
import { PersonSkills, usePersonSkills } from './PersonSkills';
import type { JobView } from './JobTitle';
import { SkillEvidence } from './SkillEvidence';
import type { SkillEvidenceView } from './skill-evidence';
import { SkillPlans } from './SkillPlans';
import type { SkillPlansView } from './skill-plans';
import { PersonNumbers } from './PersonNumbers';
import { PriorLearning } from './PriorLearning';
import type { PriorLearningView } from './prior-learning';
import { SideCard } from './SideCard';
import type { TeamRolesView } from './team-roles';
import { useAddedMark } from './useAddedMark';
import { usePersonChanges } from './usePersonChanges';

const GONE = 'This person no longer exists';
const ADDED =
  'Added. No invite has been sent yet: send one from the Invite card below. They sign in with this email address, and their account is matched to it the first time they sign in.';

const BACK = <BackTo href={PEOPLE_PATH} label={PEOPLE_TITLE} />;

/** Nobody at this address, or the person was removed while the page was open. */
function Missing({ title }: { title: string }): JSX.Element {
  return (
    <PageStack>
      <PageHeader title={title} breadcrumbs={BACK} />
      <Card>
        <EmptyState
          icon={<SearchIcon />}
          title="Nobody is at this address"
          body="They may have been removed, or the link may be mistyped."
          action={<ActionLink href={PEOPLE_PATH}>Back to people</ActionLink>}
        />
      </Card>
    </PageStack>
  );
}

function accessNote({ canEdit, canManageRoles, locked }: Abilities): string | null {
  if (locked) {
    return REASON_COPY[locked];
  }
  return canEdit || canManageRoles ? null : READ_ONLY;
}

interface NotesProps {
  added: boolean;
  stale: boolean;
  note: string | null;
}

function Notes({ added, stale, note }: NotesProps): JSX.Element {
  return (
    <>
      {added ? <Notice tone="info">{ADDED}</Notice> : null}
      {stale ? (
        <Notice tone="warning" role="alert">
          {STALE}
        </Notice>
      ) : null}
      {note ? <Notice tone="neutral">{note}</Notice> : null}
    </>
  );
}

interface OnePersonProps {
  person: Person;
  viewer: Viewer;
  added: boolean;
  teamRoles?: TeamRolesView | null;
  groups?: PersonGroupsView | null;
  courses?: PersonCoursesView | null;
  job?: JobView;
  priorLearning?: PriorLearningView | null;
  evidence?: SkillEvidenceView | null;
  plans?: SkillPlansView | null;
  ownFields?: OwnFieldsView | null;
}

/** The company's own fields in the form while it is open, and beside the courses otherwise. */
function useOwnFields(view: OwnFieldsView | null | undefined) {
  const [editing, onEditing] = useState(false);
  const isRead = view?.kind === 'fields';
  return {
    editing,
    onEditing,
    fields: isRead ? view.fields : [],
    beside: editing && isRead ? null : view,
  };
}

function hasMain({ person, courses, job, priorLearning, evidence, plans }: OnePersonProps) {
  return (
    courses ||
    priorLearning ||
    evidence ||
    plans ||
    isWaiting(person) ||
    (job && job !== 'error' && (job.title || job.skills.length > 0))
  );
}

/** What the person wants to reach in their skills, and what they finished for them. */
const PlansAndCourses = ({ person, plans, evidence }: OnePersonProps): JSX.Element => (
  <>
    <SkillPlans personId={person.id} view={plans} />
    {evidence ? <SkillEvidence view={evidence} /> : null}
  </>
);

function OnePerson(props: OnePersonProps): JSX.Element {
  const { person, viewer, added, teamRoles, groups, courses, ownFields } = props;
  const skills = usePersonSkills(person.id, cannotBeGiven(person) ? undefined : props.job);
  const job = skills.job ?? props.job;
  const invites = useInviteActions();
  // A role or a deactivation ends the invite, and a new email its link.
  const changes = usePersonChanges(person, invites.forget);
  const abilities = abilitiesFor(viewer, person);
  const { beside, ...form } = useOwnFields(ownFields);
  useAddedMark(added);
  if (changes.outcome?.result.kind === 'gone') {
    return <Missing title={GONE} />;
  }
  const invite = { person, actions: invites, canManage: canChangeInvite(viewer, person) };
  return (
    <L.Page>
      <DetailsSection
        person={person}
        canEdit={abilities.canEdit}
        {...{ changes, ...form }}
        back={BACK}
        notes={<Notes added={added} stale={changes.stale} note={accessNote(abilities)} />}
      />
      {person.learning ? <PersonNumbers learning={person.learning} /> : null}
      <L.Columns data-single={!hasMain({ ...props, job: skills.job }) || undefined}>
        <L.Main>
          {courses ? <CoursesSection view={courses} /> : null}
          <PersonSkills {...skills} />
          <PriorLearning personId={person.id} view={props.priorLearning} />
          <PlansAndCourses {...props} />
          <InviteSection {...invite} />
        </L.Main>
        <SideCard
          {...{ person, viewer, abilities, changes, teamRoles, groups, job }}
          ownFields={beside}
          work={form.editing ? undefined : person.work}
        />
      </L.Columns>
    </L.Page>
  );
}

export interface PersonScreenProps {
  view: PersonView;
  /** Who is looking, from `/me`. It only decides what is offered; the API decides what is done. */
  viewer: Viewer;
  /** The address says this person was just added. */
  added: boolean;
  /** The roles the person holds over teams; null or left out when the viewer may not see them. */
  teamRoles?: TeamRolesView | null;
  /** The groups the person is in; null or left out when groups are closed to the viewer. */
  groups?: PersonGroupsView | null;
  /** The courses the person has; null or left out when the viewer may not see them. */
  courses?: PersonCoursesView | null;
  job?: JobView;
  /** What they learned elsewhere; null or left out when there is none the viewer may see. */
  priorLearning?: PriorLearningView | null;
  /** What they finished for a skill; null or left out when there is none the viewer may see. */
  evidence?: SkillEvidenceView | null;
  /** Their skill plans; null or left out when there is nothing to see or to start. */
  plans?: SkillPlansView | null;
  /** The company's own fields; null or left out when there is none the viewer may see. */
  ownFields?: OwnFieldsView | null;
}

/** One person's page: the person, or why there is none to show. */
export function PersonScreen(props: PersonScreenProps): JSX.Element {
  const { view, ...shared } = props;
  // A person this page has shown and now cannot find was removed while it was open.
  const [shown, setShown] = useState(view.kind === 'person');
  if (view.kind === 'person' && !shown) {
    setShown(true);
  }
  if (view.kind === 'missing') {
    return <Missing title={shown ? GONE : 'This person does not exist'} />;
  }
  if (view.kind === 'problem') {
    return (
      <PageStack>
        <PageHeader title="Person" breadcrumbs={BACK} />
        <ProblemCard problem={view.problem} />
      </PageStack>
    );
  }
  return <OnePerson person={view.person} {...shared} />;
}
