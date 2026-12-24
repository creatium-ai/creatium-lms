'use client';

import { styled } from '@mui/material/styles';
import { Button, PageHeader } from '@open-lms/maker-ui';
import { useRouter } from 'next/navigation';
import type { JSX } from 'react';
import { PageStack } from '../../../_ui/parts';
import { IMPORT_CSV } from '../_copy/import';
import { PEOPLE_INTRO, TEAMS_PEOPLE_INTRO } from '../_copy/people';
import { InviteButton } from '../_invite/InviteDialog';
import type { InviteSetup } from '../_invite/setup';
import { SectionNav } from '../_sections/SectionNav';
import { IMPORT_PATH } from './list-state';
import type { ListView } from './load';
import { PeopleList } from './PeopleList';

export interface PeopleScreenProps {
  title: string;
  view: ListView;
  /**
   * What the invite dialog needs, for a person who may invite; null hides the ways to invite, to
   * send an invite again and to cancel one. The API decides who may.
   */
  invite: InviteSetup | null;
  /** From `/me`: the person sees only the people of the teams they manage. The API decides who. */
  teamsOnly?: boolean;
  /** The address asked for a search the API would refuse. */
  refusedSearch?: boolean;
}

/** A phone leaves out the line under a title, but whose people these are must be said there too. */
const TeamsHead = styled('div')({ '&& p': { display: 'block' } });

/** The two ways to bring people in, for a person who may. */
function AddingPeople({ setup }: { setup: InviteSetup }): JSX.Element {
  const router = useRouter();
  return (
    <>
      <Button variant="secondary" onClick={() => router.push(IMPORT_PATH)}>
        {IMPORT_CSV}
      </Button>
      <InviteButton setup={setup} />
    </>
  );
}

/** The People page: its heading, then the list. */
export function PeopleScreen(props: PeopleScreenProps): JSX.Element {
  const { title, view, invite, teamsOnly = false, refusedSearch } = props;
  const head = (
    <PageHeader
      tabs={<SectionNav current="people" everyone={!teamsOnly} />}
      title={title}
      description={teamsOnly ? TEAMS_PEOPLE_INTRO : PEOPLE_INTRO}
      actions={invite ? <AddingPeople setup={invite} /> : undefined}
    />
  );
  return (
    <PageStack>
      {teamsOnly ? <TeamsHead>{head}</TeamsHead> : head}
      <PeopleList view={view} refusedSearch={refusedSearch} canInvite={invite !== null} />
    </PageStack>
  );
}
