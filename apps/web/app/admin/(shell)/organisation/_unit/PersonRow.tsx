'use client';

import type { PersonLearning } from '@open-lms/contracts';
import { Avatar, Lozenge } from '@open-lms/maker-ui';
import type { JSX, ReactNode } from 'react';
import { NameLink } from '../../../_list/styles';
import { STATUS_COPY, statusLine } from '../../people/_copy/people';
import { personName } from '../_copy/people';
import { Quiet } from '../_tree/styles';
import { Email, PersonFacts } from './learning-styles';
import { MemberLearning } from './MemberLearning';
import { PersonItem, PersonName, PersonText, Row, RowEnd } from './styles';

interface PersonRowProps {
  person: {
    id: string;
    displayName: string | null;
    email: string;
    status: keyof typeof STATUS_COPY;
  };
  /** Whether the viewer may open the person's own page. */
  linked: boolean;
  /** Lines about their place here, each left out when null. */
  notes: readonly (string | null)[];
  /** How they are doing, where the list says so and the viewer may see it. */
  learning?: PersonLearning | null;
  /** What can be done with their place here, at the end of the row. */
  action?: ReactNode;
}

/** One person of a unit, or one of its managers. */
export function PersonRow({
  person,
  linked,
  notes,
  learning,
  action,
}: PersonRowProps): JSX.Element {
  const name = personName(person);
  const status = STATUS_COPY[person.status];
  return (
    // Takes the focus when it is the first row "show more" brought and nothing in it can.
    <PersonItem tabIndex={-1}>
      <Avatar name={name} />
      <PersonFacts>
        <PersonText>
          <Row>
            {linked ? (
              <NameLink href={`/admin/people/${person.id}`}>{name}</NameLink>
            ) : (
              <PersonName>{name}</PersonName>
            )}
            {person.status === 'active' ? null : (
              <Lozenge tone={status.tone}>{statusLine(person.status)}</Lozenge>
            )}
          </Row>
          {person.displayName === null ? null : <Email title={person.email}>{person.email}</Email>}
          {notes.map((note) => (note === null ? null : <Quiet key={note}>{note}</Quiet>))}
        </PersonText>
        {learning ? <MemberLearning learning={learning} /> : null}
      </PersonFacts>
      {action ? <RowEnd>{action}</RowEnd> : null}
    </PersonItem>
  );
}
