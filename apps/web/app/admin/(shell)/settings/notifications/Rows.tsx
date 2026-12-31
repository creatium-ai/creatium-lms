import type { AdminNotification } from '@open-lms/contracts';
import { Button, ChevronRightIcon, EmptyState } from '@open-lms/maker-ui';
import { useIsClient } from '../../../../_ui/useIsClient';
import { PastEnd } from '../../../_list/PastEnd';
import { AdminIcon } from '../../../_ui/AdminIcon';
import { Card } from '../../../_ui/parts';
import { Rows as List } from '../../../_ui/settings-styles';
import { how, path } from './copy';
import * as S from './styles';

const locale = 'en-US';
const numeric = 'numeric';
function day(date: Date, now: Date) {
  if (date.toDateString() === now.toDateString()) {
    return 'Today';
  }
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  if (date.toDateString() === tomorrow.toDateString()) {
    return 'Tomorrow';
  }
  return date.toLocaleDateString(locale, {
    month: 'short',
    day: numeric,
    year: date.getFullYear() === now.getFullYear() ? undefined : numeric,
  });
}

function When({ at }: { at: string }) {
  const local = useIsClient();
  const date = new Date(at);
  const clock = date.toLocaleTimeString(locale, { hour: numeric, minute: '2-digit' });
  return (
    <time dateTime={at}>{local ? `${day(date, new Date())}, ${clock}` : at.slice(0, 10)}</time>
  );
}

interface RowProps {
  row: AdminNotification;
  ask: (item: AdminNotification) => void;
}

function Details({ row, ask }: RowProps) {
  if (row.state === 'sent') {
    return (
      <Button variant="secondary" id={'result-' + row.id} onClick={() => ask(row)}>
        {how}
      </Button>
    );
  }
  return (
    <>
      <p>
        Scheduled for <When at={row.sendAt} />
      </p>
      <Button variant="secondary" onClick={() => ask(row)}>
        Cancel notification
      </Button>
    </>
  );
}

function Row({ row, ask }: RowProps) {
  const { title, audience, state, opened, recipients, sendAt } = row;
  const scheduled = state === 'scheduled';
  const when = <When at={sendAt} />;
  return (
    <li>
      <details id={'notice-' + row.id}>
        <S.Row>
          <S.Words>
            <span>
              <strong>{title}</strong>
              {row.reminder && <span>Reminder</span>}
              <small>
                {audience.name}
                {!scheduled && <> &middot; {when}</>}
              </small>
            </span>
            {scheduled ? (
              when
            ) : (
              <span>
                {opened} of {recipients} opened
              </span>
            )}
          </S.Words>
          <ChevronRightIcon size={18} />
        </S.Row>
        <S.Details>
          <Details row={row} ask={ask} />
        </S.Details>
      </details>
    </li>
  );
}

interface Props extends Pick<RowProps, 'ask'> {
  rows: AdminNotification[];
  later: boolean;
}

export function Rows({ rows, ask, later }: Props) {
  if (!rows.length) {
    const icon = <AdminIcon name="bell" />;
    return (
      <Card>
        {later ? (
          <PastEnd icon={icon} href={path} />
        ) : (
          <EmptyState
            icon={icon}
            title="No notifications yet"
            body="Send a message now or schedule it for later."
          />
        )}
      </Card>
    );
  }
  return (
    <List component="ul">
      {rows.map((row) => (
        <Row key={row.id} row={row} ask={ask} />
      ))}
    </List>
  );
}
