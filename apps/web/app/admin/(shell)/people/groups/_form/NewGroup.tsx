'use client';

import { Button } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { ActionLink } from '../../../../_ui/parts';
import { CardButtons, SmallCard } from '../../_add/SmallCard';
import * as S from '../../_person/styles';
import { GROUPS_PATH } from '../_list/list-state';
import { NEW_GROUP } from '../_copy/groups';
import { GroupFields } from './GroupFields';
import { useNewGroup } from './useNewGroup';

/** The new group page: a name and a description. People are added on the group itself. */
export function NewGroup(): JSX.Element {
  const { form, sending } = useNewGroup();
  return (
    <SmallCard
      title={NEW_GROUP.title}
      lead={NEW_GROUP.lead}
      back={{ href: GROUPS_PATH, label: 'Groups' }}
    >
      <S.Form onSubmit={form.submit} noValidate aria-label={NEW_GROUP.title}>
        <GroupFields form={form} />
        <CardButtons>
          <ActionLink href={GROUPS_PATH}>Cancel</ActionLink>
          <Button type="submit" loading={sending} busyLabel={NEW_GROUP.making}>
            {NEW_GROUP.make}
          </Button>
        </CardButtons>
      </S.Form>
    </SmallCard>
  );
}
