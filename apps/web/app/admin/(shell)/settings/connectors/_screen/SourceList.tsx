'use client';

import { Button, Lozenge, Menu } from '@open-lms/maker-ui';
import { useEffect, useState, type JSX } from 'react';
import { timeAgo } from '../../../../_ui/time-ago';
import { readsText, usedBy } from './copy';
import { Logo } from './logos';
import * as S from './styles';
import type { Source } from './sources';

const LOGO_SIZE = 28;

interface CardActions {
  onSetUp: (source: Source) => void;
  onRemove: (source: Source) => void;
}

interface SourceListProps extends CardActions {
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

const Added = ({ source }: { source: Source }): JSX.Element => (
  <S.Facts>
    <Lozenge tone="success" dot>
      Open to learners
    </Lozenge>
    <span>{usedBy(source)}</span>
    <LastSync at={source.lastSyncedAt} />
  </S.Facts>
);

function Action({ source, onSetUp, onRemove }: CardActions & { source: Source }): JSX.Element {
  const { name, added } = source;
  return added ? (
    <Menu
      label={`Actions for ${name}`}
      items={[
        { id: 'edit', label: 'Edit', onSelect: () => onSetUp(source) },
        { id: 'remove', label: 'Remove', danger: true, onSelect: () => onRemove(source) },
      ]}
    />
  ) : (
    <Button variant="secondary" aria-label={`Connect ${name}`} onClick={() => onSetUp(source)}>
      Connect
    </Button>
  );
}

/** Every app this install has, a card each: one to connect, or how the connected one is doing. */
export const SourceList = ({ sources, ...actions }: SourceListProps): JSX.Element => (
  <S.Frame>
    <S.Grid aria-label="Connectors">
      {sources.map((source) => (
        <S.Item key={source.id}>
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
        </S.Item>
      ))}
    </S.Grid>
  </S.Frame>
);
