'use client';

import { Avatar, Lozenge, Menu } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { personMenu } from '../../../organisation/_copy/members';
import { nameOf, STATUS_COPY, statusLine } from '../../_copy/people';
import { personHref } from '../../_list/ListResults';
import * as S from '../../_list/styles';
import { REMOVE } from '../_copy/groups';
import { heldUnlike } from './held-by';
import type { MemberRow } from './load';
import { canRemove, type GroupAbilities } from './rules';
import { MemberFacts, MemberLine } from './styles';

const CAPTION = 'Members';

export interface MemberResultsProps {
  members: readonly MemberRow[];
  /** Who keeps the group: people who are in it in the same way need no word about it. */
  groupSource: string;
  abilities: GroupAbilities;
  /** The next members are on their way; these stay, dimmed. */
  busy: boolean;
  onRemove: (member: MemberRow) => void;
}
type OneMember = Omit<MemberResultsProps, 'members' | 'busy'> & { member: MemberRow };

/** Offered only for a place the API would remove: one given by hand. */
function MemberMenu({ member, abilities, onRemove }: OneMember): JSX.Element | null {
  return canRemove(abilities, member.sources) ? (
    <S.RowMenu>
      <Menu
        label={personMenu(nameOf(member))}
        items={[{ id: 'remove', label: REMOVE, danger: true, onSelect: () => onRemove(member) }]}
      />
    </S.RowMenu>
  ) : null;
}

/** Only what is unusual: that they cannot sign in or never did, or are in unlike the others. */
function Unusual({ member, groupSource }: OneMember): JSX.Element | null {
  const { status, sources } = member;
  const held = heldUnlike(groupSource, sources);
  return status === 'active' && held === null ? null : (
    <MemberFacts>
      {status === 'active' ? null : (
        <Lozenge tone={STATUS_COPY[status].tone}>{statusLine(status)}</Lozenge>
      )}
      {held === null ? null : <S.FactLine>{held}</S.FactLine>}
    </MemberFacts>
  );
}

/** One member: a link to the person, what is unusual about them, then the menu to remove them. */
function MemberRowLine(props: OneMember): JSX.Element {
  const { member } = props;
  return (
    <MemberLine>
      <Avatar name={nameOf(member)} />
      <S.RowWho>
        <S.NameLink href={personHref(member.id)}>{nameOf(member)}</S.NameLink>
        {/* A person without a name goes by their email, not said twice. */}
        {member.name === null ? null : <S.EmailLine>{member.email}</S.EmailLine>}
      </S.RowWho>
      <Unusual {...props} />
      <MemberMenu {...props} />
    </MemberLine>
  );
}

/** One page of members: a row each, on one card where there is room for one. */
export function MemberResults({ members, busy, ...rest }: MemberResultsProps): JSX.Element {
  return (
    <S.ListCard aria-busy={busy || undefined}>
      <S.Rows aria-label={CAPTION}>
        {members.map((member) => (
          <MemberRowLine key={member.id} member={member} {...rest} />
        ))}
      </S.Rows>
    </S.ListCard>
  );
}
