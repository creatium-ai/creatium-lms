'use client';

import { styled } from '@mui/material/styles';
import { Button, IconButton, Menu, MoreIcon, PageHeader } from '@open-lms/maker-ui';
import { useRouter } from 'next/navigation';
import type { JSX } from 'react';
import { PageStack } from '../../../_ui/parts';
import type { May } from '../_choose/useChoice';
import { IMPORT_CSV } from '../_copy/import';
import { PEOPLE_INTRO, TEAMS_PEOPLE_INTRO } from '../_copy/people';
import { InviteButton } from '../_invite/InviteDialog';
import type { InviteSetup } from '../_invite/setup';
import { SectionNav } from '../_sections/SectionNav';
import { IMPORT_PATH } from './list-state';
import type { ListView } from './load';
import { PeopleList } from './PeopleList';
import * as S from './styles';
import { WaitingNotice } from './WaitingNotice';

const MORE_WAYS = 'More ways to add people';

export interface PeopleScreenProps {
  title: string;
  view: ListView;
  /**
   * What the invite dialog needs, for a person who may invite; null hides the ways to
   * bring people in. The API decides who may.
   */
  invite: InviteSetup | null;
  /** How many people wait for an admin to let them in. */
  waiting?: number;
  /** From `/me`: the person sees only the people of the teams they manage. The API decides who. */
  teamsOnly?: boolean;
  /** The address asked for a search the API would refuse. */
  refusedSearch?: boolean;
  may?: May;
}

/** A phone leaves out the line under a title, but whose people these are must be said there too. */
const TeamsHead = styled('div')({ '&& p': { display: 'block' } });

/** The two ways to bring people in, for a person who may. A phone has the second in a menu. */
function AddingPeople({ setup }: { setup: InviteSetup }): JSX.Element {
  const router = useRouter();
  const openImport = (): void => router.push(IMPORT_PATH);
  return (
    <>
      <S.WideAction>
        <Button variant="secondary" onClick={openImport}>
          {IMPORT_CSV}
        </Button>
      </S.WideAction>
      <InviteButton setup={setup} />
      <S.PhoneAction>
        <Menu
          label={MORE_WAYS}
          items={[{ id: 'import', label: IMPORT_CSV, onSelect: openImport }]}
          renderTrigger={(trigger) => (
            <IconButton {...trigger} size="lg" aria-label={MORE_WAYS}>
              <MoreIcon size={18} strokeWidth={2.6} />
            </IconButton>
          )}
        />
      </S.PhoneAction>
    </>
  );
}

/** The People page: its heading, then the list. */
export function PeopleScreen(props: PeopleScreenProps): JSX.Element {
  const { title, view, invite, waiting = 0, teamsOnly = false, refusedSearch, may } = props;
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
      {waiting > 0 ? <WaitingNotice count={waiting} /> : null}
      <PeopleList view={view} refusedSearch={refusedSearch} may={may} />
    </PageStack>
  );
}
