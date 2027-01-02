import type { CalendarEvent, CalendarEventsWhen } from '@open-lms/contracts';
import { Button, CalendarIcon, EmptyState } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { ListCard } from '../../settings/people-fields/_screen/styles';
import * as Rows from '../../settings/sign-in/_screen/styles';
import * as C from '../_copy';
import * as S from './styles';

export type Asked =
  | { kind: 'form'; event: CalendarEvent | null }
  | { kind: 'delete'; event: CalendarEvent }
  | { kind: 'import' };

interface RowProps {
  event: CalendarEvent;
  ask: (asked: Asked) => void;
}

function Facts({ event }: { event: CalendarEvent }): JSX.Element {
  const { place, link } = event;
  return (
    <Rows.Facts>
      <span>{C.whenText(event)}</span>
      {place ? <span>{place}</span> : null}
      {link ? (
        <S.Link href={link} target="_blank" rel="noreferrer">
          {C.LINK}
        </S.Link>
      ) : null}
      <span>{C.forText(event)}</span>
    </Rows.Facts>
  );
}

const EventRow = ({ event, ask }: RowProps): JSX.Element => (
  <Rows.Row>
    <Rows.TokenText>
      <Rows.Name>{event.title}</Rows.Name>
      <Facts event={event} />
    </Rows.TokenText>
    <Rows.RowActions>
      <Button
        size="sm"
        variant="secondary"
        aria-label={`${C.CHANGE} ${event.title}`}
        onClick={() => ask({ kind: 'form', event })}
      >
        {C.CHANGE}
      </Button>
      <Button
        size="sm"
        variant="tertiary"
        aria-label={`${C.REMOVE.button} ${event.title}`}
        onClick={() => ask({ kind: 'delete', event })}
      >
        {C.REMOVE.button}
      </Button>
    </Rows.RowActions>
  </Rows.Row>
);

interface ListProps extends Pick<RowProps, 'ask'> {
  items: readonly CalendarEvent[];
  when: CalendarEventsWhen;
  label: string;
}

export const EventList = ({ items, when, label, ask }: ListProps): JSX.Element => (
  <ListCard>
    {items.length > 0 ? (
      <Rows.WideRows aria-label={label}>
        {items.map((event) => (
          <EventRow key={event.id} event={event} ask={ask} />
        ))}
      </Rows.WideRows>
    ) : (
      <EmptyState icon={<CalendarIcon />} {...C.EMPTY[when]} />
    )}
  </ListCard>
);
