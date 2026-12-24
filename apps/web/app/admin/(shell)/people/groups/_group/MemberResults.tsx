'use client';

import { Avatar } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { nameOf, statusLine } from '../../_copy/people';
import { personHref } from '../../_list/ListResults';
import * as S from '../../_list/styles';
import { QuietButton } from '../../_person/styles';
import { heldBy } from './held-by';
import type { MemberRow } from './load';
import { canRemove, type GroupAbilities } from './rules';
import { MemberLine } from './styles';

const CAPTION = 'Members';

export interface MemberResultsProps {
  members: readonly MemberRow[];
  abilities: GroupAbilities;
  /** The next members are on their way; these stay, dimmed. */
  busy: boolean;
  onRemove: (member: MemberRow) => void;
}
type OneMember = Omit<MemberResultsProps, 'members' | 'busy'> & { member: MemberRow };

function RemoveButton({ member, abilities, onRemove }: OneMember): JSX.Element | null {
  return canRemove(abilities, member.sources) ? (
    <S.RowMenu>
      <QuietButton
        variant="tertiary"
        aria-label={`Remove ${nameOf(member)}`}
        onClick={() => onRemove(member)}
      >
        Remove
      </QuietButton>
    </S.RowMenu>
  ) : null;
}

/** One member: a link to the person, how they are in, then Remove when it may be used. */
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
      <S.RowFacts>
        {statusLine(member.status)}, {heldBy(member.sources).toLowerCase()}
      </S.RowFacts>
      <RemoveButton {...props} />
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
