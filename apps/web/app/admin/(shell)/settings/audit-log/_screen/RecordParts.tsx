'use client';

import type { AuditEvent, AuditParty } from '@open-lms/contracts';
import { Avatar, Lozenge } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { PersonLink } from '../../../people/_pick/PersonLink';
import { actionSaid } from '../_copy/actions';
import { detailLines, type UnitNames } from '../_copy/details';
import { hasPage, partyKind, partyName, partyStatus } from '../_copy/party';
import * as S from './styles';

interface PartyProps {
  party: AuditParty | null;
}

/** The name today, which opens the page of a person who has one. */
function PartyName({ party }: PartyProps): JSX.Element {
  const name = partyName(party);
  return hasPage(party) ? <PersonLink id={party.id} name={name} /> : <S.Name>{name}</S.Name>;
}

/** What the party is when it is not a person, and how it stands today. */
function PartyFacts({ party }: PartyProps): JSX.Element {
  const kind = partyKind(party);
  const status = partyStatus(party);
  return (
    <>
      {kind ? <S.Small>{kind}</S.Small> : null}
      {status ? <Lozenge tone={status.tone}>{status.label}</Lozenge> : null}
    </>
  );
}

/** Initials, or an empty round where there is no name to take them from. */
export function Face({ party }: PartyProps): JSX.Element {
  return party !== null && party.name === null ? (
    <S.NoFace aria-hidden="true" />
  ) : (
    <Avatar name={partyName(party)} />
  );
}

/** "Priya Shah gave a role". */
export const WhoDid = ({ record }: { record: AuditEvent }): JSX.Element => (
  <S.Line>
    <PartyName party={record.actor} />
    <span>{actionSaid(record.action)}</span>
    <PartyFacts party={record.actor} />
  </S.Line>
);

/** What it was done to, with the details. */
export function DoneTo({ record, units }: { record: AuditEvent; units: UnitNames }): JSX.Element {
  const lines = detailLines(record, units);
  return (
    <S.Line data-quiet="">
      <PartyName party={record.subject} />
      <PartyFacts party={record.subject} />
      {lines.length > 0 ? (
        <S.Details>
          {lines.map((line) => (
            <S.Small key={line}>{line}</S.Small>
          ))}
        </S.Details>
      ) : null}
    </S.Line>
  );
}
