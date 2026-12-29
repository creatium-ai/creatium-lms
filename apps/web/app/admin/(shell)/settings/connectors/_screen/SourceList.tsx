'use client';

import { Button, Lozenge, Menu } from '@open-lms/maker-ui';
import { useEffect, useState, type JSX } from 'react';
import { timeAgo } from '../../../../_ui/time-ago';
import { readsText, secretText, usedBy } from './copy';
import { Logo } from './logos';
import { Problem } from './Problem';
import * as S from './styles';
import { isLost, type Source } from './sources';
import { cardId } from './useCardFocus';

const LOGO_SIZE = 28;

interface CardActions {
  /** The admin wants to enter the company's own apps, also where a ready-made one exists. */
  ownApps: boolean;
  /** The source that is being turned on, or null. */
  turningOn: string | null;
  onTurnOn: (source: Source) => void;
  onSetUp: (source: Source) => void;
  onRemove: (source: Source) => void;
}

interface SourceListProps extends CardActions {
  /** The source that could not be turned on, and why, or null. */
  notTurnedOn: { id: string; problem: string } | null;
  sources: readonly Source[];
}

/** Drawn once the page runs in the browser, because only the reader's own clock can say it. */
function LastSync({ at }: { at: string | null }): JSX.Element {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => setNow(new Date()), [at]);
  if (at === null) {
    return <>Never synced</>;
  }
  return <time dateTime={at}>{now === null ? null : `Synced ${timeAgo(at, now)}`}</time>;
}

function Added({ source }: { source: Source }): JSX.Element {
  const isBroken = source.refused || isLost(source);
  const advice = secretText(source);
  return (
    <S.Facts>
      <Lozenge tone={isBroken ? 'warning' : 'success'} dot>
        {isBroken ? 'Not working' : 'Open to learners'}
      </Lozenge>
      {advice === null ? null : <span>{advice}</span>}
      <span>{usedBy(source)}</span>
      <LastSync at={source.lastSyncedAt} />
    </S.Facts>
  );
}

interface ActionProps extends CardActions {
  source: Source;
}

/** For one that is on with the ready-made app: it has no details to edit. */
function ReadyMadeAction({ source, ownApps, onSetUp, onRemove }: ActionProps): JSX.Element {
  const [text, act] = ownApps ? ['Use own app', onSetUp] : ['Turn off', onRemove];
  const label = ownApps ? `Use own app for ${source.name}` : `Turn off ${source.name}`;
  return (
    <Button variant="secondary" aria-label={label} onClick={() => act(source)}>
      {text}
    </Button>
  );
}

function Action(props: ActionProps): JSX.Element {
  const { source, ownApps, turningOn, onTurnOn, onSetUp, onRemove } = props;
  const { id, name, added, uses, readyMade } = source;
  if (uses === 'ready_made') {
    return <ReadyMadeAction {...props} />;
  }
  const connect = readyMade && !ownApps ? onTurnOn : onSetUp;
  return added ? (
    <Menu
      label={`Actions for ${name}`}
      items={[
        { id: 'edit', label: 'Edit', onSelect: () => onSetUp(source) },
        { id: 'remove', label: 'Remove', danger: true, onSelect: () => onRemove(source) },
      ]}
    />
  ) : (
    <Button
      variant="secondary"
      aria-label={`Connect ${name}`}
      loading={turningOn === id}
      onClick={() => connect(source)}
    >
      Connect
    </Button>
  );
}

/** Every app this install has, a card each: one to connect, or how the connected one is doing. */
export const SourceList = ({
  sources,
  notTurnedOn: notOn,
  ...actions
}: SourceListProps): JSX.Element => (
  <S.Frame>
    <S.Grid aria-label="Connectors">
      {sources.map((source) => (
        <S.Item key={source.id} id={cardId(source)}>
          <S.AppCard>
            <S.Tile>
              <Logo source={source} size={LOGO_SIZE} />
            </S.Tile>
            <S.Text>
              <S.Name>{source.name}</S.Name>
              <S.Reads>{readsText(source)}</S.Reads>
              {source.added ? <Added source={source} /> : null}
            </S.Text>
            <Action source={source} {...actions} />
          </S.AppCard>
          <Problem text={notOn?.id === source.id ? notOn.problem : null} />
        </S.Item>
      ))}
    </S.Grid>
  </S.Frame>
);
