'use client';

import type { AuditEvent, AuditParty } from '@open-lms/contracts';
import { Avatar, Lozenge } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { SyncPicture } from '../../../../_ui/SyncPicture';
import { PersonLink } from '../../../people/_pick/PersonLink';
import { actionSaid } from '../_copy/actions';
import { detailLines, type UnitNames } from '../_copy/details';
import {
  CONNECTION_MADE,
  hasPage,
  isUnnamedConnection,
  partyKind,
  partyName,
  partyStatus,
  type ConnectionTimes,
} from '../_copy/party';
import * as S from './styles';
import { When } from './When';

/** What was looked up beside the records, which keep only ids. */
export interface Known {
  units: UnitNames;
  connections: ConnectionTimes;
}
interface RecordProps {
  record: AuditEvent;
  known: Known;
}

interface PartyProps {
  party: AuditParty | null;
}

/** The name today, which opens the page of a person who has one. */
function PartyName({ party, known }: PartyProps & { known: Known }): JSX.Element {
  const madeAt = isUnnamedConnection(party) ? known.connections[party.id] : undefined;
  if (madeAt !== undefined) {
    return (
      <S.Name>
        {CONNECTION_MADE} <When at={madeAt} />
      </S.Name>
    );
  }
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

/** Initials, or an empty round for someone who is gone and has no name to take them from. */
export function Face({ party }: PartyProps): JSX.Element {
  if (isUnnamedConnection(party)) {
    return <SyncPicture name={partyName(party)} />;
  }
  return party !== null && party.name === null ? (
    <S.NoFace aria-hidden="true" />
  ) : (
    <Avatar name={partyName(party)} />
  );
}

/** "Priya Shah gave a role". */
export const WhoDid = ({ record, known }: RecordProps): JSX.Element => (
  <S.Line>
    <PartyName party={record.actor} known={known} />
    <span>{actionSaid(record.action)}</span>
    <PartyFacts party={record.actor} />
  </S.Line>
);

/** What it was done to, with the details. */
export function DoneTo({ record, known }: RecordProps): JSX.Element {
  const lines = detailLines(record, known.units);
  return (
    <S.Line data-quiet="">
      <PartyName party={record.subject} known={known} />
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
