'use client';

import { EmptyState, KeyIcon, RefreshIcon } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import type { ScimToken } from '@open-lms/contracts';
import { Fold, Lead } from '../../../../_ui/Fold';
import { NOT_LOADED } from '../_copy/screen';
import * as C from '../_copy/sync';
import type { SyncView } from '../_state/load';
import { AddButton } from './AddButton';
import { ChangeNotice } from './ChangeNotice';
import { CreateTokenDialog } from './CreateTokenDialog';
import { Problem } from './Problem';
import { RevokeToken } from './RevokeToken';
import * as S from './styles';
import { SyncAddress } from './SyncAddress';
import { TokenList } from './TokenList';
import { useAsk } from './useAsk';
import { useChanges } from './useChanges';

/** What was asked about the tokens: to make one, or to revoke this one. */
export type TokenAsk = { kind: 'create' } | { kind: 'revoke'; token: ScimToken };

interface BodyProps {
  tokens: SyncView['tokens'];
  busy: boolean;
  onRevoke: (token: ScimToken) => void;
}

function Body({ tokens, busy, onRevoke }: BodyProps): JSX.Element {
  if (tokens.kind === 'problem') {
    return <Problem problem={tokens.problem} rows={C.ROWS} />;
  }
  return tokens.items.length > 0 ? (
    <TokenList tokens={tokens.items} busy={busy} onRevoke={onRevoke} />
  ) : (
    <EmptyState icon={<KeyIcon />} {...C.EMPTY} />
  );
}

/** How a directory keeps accounts up to date: where it sends changes, and the tokens it may use. */
export function SyncCard({ view }: { view: SyncView }): JSX.Element {
  const changes = useChanges();
  const { asked, open, times, ask, close } = useAsk<TokenAsk>();
  const { address, tokens } = view;
  const revoking = asked?.kind === 'revoke';
  const unread = tokens.kind === 'problem';
  return (
    <Fold
      title={C.TITLE}
      icon={<RefreshIcon size={22} />}
      state={unread ? NOT_LOADED : C.stateText(tokens.items)}
      alert={unread || changes.said !== null}
    >
      <Lead>{C.LEAD}</Lead>
      <SyncAddress address={address} />
      <S.Subhead>{C.TOKENS}</S.Subhead>
      <ChangeNotice changes={changes} shown={tokens} />
      <Body
        tokens={tokens}
        busy={changes.pending}
        onRevoke={(token) => ask({ kind: 'revoke', token })}
      />
      {unread ? null : (
        <S.Under>
          <AddButton label={C.CREATE.open} onClick={() => ask({ kind: 'create' })} />
        </S.Under>
      )}
      {/* A new form each time, so neither a name nor a secret is left in it. */}
      <CreateTokenDialog key={times} open={open && !revoking} changes={changes} onClose={close} />
      <RevokeToken
        open={open && revoking}
        token={revoking ? asked.token : null}
        changes={changes}
        onClose={close}
      />
    </Fold>
  );
}
