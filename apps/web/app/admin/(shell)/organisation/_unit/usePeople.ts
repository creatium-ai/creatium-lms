'use client';

import type { OrgUnit, OrgUnitMember, OrgUnitMemberList } from '@open-lms/contracts';
import { useState } from 'react';
import type { Answer } from '../_data/answer';
import type { DataQuery } from '../_data/client';
import { useOnceTrue } from '../_data/useOnceTrue';
import { usePages, type Pages } from '../_data/usePages';
import { useMemberChange, type MemberChanges } from './useMemberChange';

/** With no more people than this, looking down the list is quicker than a search. */
const FEW = 8;

export interface UnitPeople {
  members: Pages<OrgUnitMember>;
  changes: MemberChanges;
  text: string;
  setText: (text: string) => void;
  /** Whether the people of the teams inside are listed too. */
  below: boolean;
  setBelow: (below: boolean) => void;
  /** Whether there are enough people for a search box. */
  searchable: boolean;
}

const queryOf = (id: string, search: string, below: boolean): DataQuery => ({
  view: 'members',
  id,
  ...(below ? { below: 'true' } : {}),
  ...(search === '' ? {} : { q: search }),
});

/** The people of the open team, as its list and its main button share them. */
export function usePeople(unit: OrgUnit, first: Answer<OrgUnitMemberList>): UnitPeople {
  const [text, setText] = useState('');
  const [below, setBelow] = useState(false);
  const members = usePages<OrgUnitMember>(queryOf(unit.id, text.trim(), below), first);
  const changes = useMemberChange(unit.id, members.again);
  const searchable = useOnceTrue(
    unit.memberCount > FEW || members.items.length > FEW || members.hasMore,
  );
  return { members, changes, text, setText, below, setBelow, searchable };
}
