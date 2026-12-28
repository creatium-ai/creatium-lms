'use client';

import { ConfirmDialog } from '@open-lms/maker-ui';
import { useEffect, useState, type JSX } from 'react';
import { COACHES_LINE, COACHES_SWITCH, CONNECTED } from '../../_connections/connection-copy';
import { useConnections, type Connections } from '../../_connections/use-connections';
import type { Connector } from '../../_learning/model';
import type { SettingsProps } from '../types';
import { ConnectorNews } from './ConnectorNews';
import { useLook } from './look';

interface ConnectorRowProps {
  connector: Connector;
  connections: Connections;
  onLeave: () => void;
}

function CoachSwitch({ connector, connections }: Omit<ConnectorRowProps, 'onLeave'>) {
  const { settings: styles } = useLook();
  const { busy, share, unsure } = connections;
  const { id, coachesMayUse, name } = connector;
  const isUnsure = unsure.includes(id);
  // A press on what nobody knows could do the opposite of what the person wants.
  const isStill = busy !== null || isUnsure;
  if (coachesMayUse === null) {
    return null;
  }
  return (
    <label className={styles.share}>
      <input
        // A switch is on or off. What nobody knows is a checkbox that is neither.
        ref={(box) => {
          if (box !== null) {
            box.indeterminate = isUnsure;
          }
        }}
        type="checkbox"
        role={isUnsure ? undefined : 'switch'}
        aria-label={`${COACHES_SWITCH}: ${name}`}
        checked={coachesMayUse}
        // Not `disabled`, which would drop the keyboard focus from the switch just used.
        aria-disabled={isStill}
        // The browser takes the mixed state off a box that is pressed, unless the press is undone.
        onClick={(event) => (isUnsure ? event.preventDefault() : undefined)}
        onChange={() => (isStill ? undefined : void share(connector, !coachesMayUse))}
      />
      {COACHES_SWITCH}
    </label>
  );
}

/** Only the name, and what needs the person. The rest is a press away, so the list stays short. */
function About({ connector, connections }: Omit<ConnectorRowProps, 'onLeave'>): JSX.Element {
  const { settings: styles, ui } = useLook();
  const { name, text, logo, state, detail } = connector;
  const [open, setOpen] = useState(false);
  return (
    <>
      <span className={styles.logo} aria-hidden="true">
        {logo === null ? name.charAt(0) : <img src={logo} alt="" />}
      </span>
      <span className={ui.text}>
        <button
          type="button"
          className={styles.more}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          <b>{name}</b>
          <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>
        {state !== null && (open || state !== CONNECTED) ? <span>{state}</span> : null}
        {open ? <span>{text}</span> : null}
        {open && detail !== null ? <span>{detail}</span> : null}
        {open ? <CoachSwitch connector={connector} connections={connections} /> : null}
      </span>
    </>
  );
}

function ConnectorRow({ connector, connections, onLeave }: ConnectorRowProps): JSX.Element {
  const { settings: styles, ui, connectors } = useLook();
  const { id, name, connected, reconnect } = connector;
  const { busy, connect } = connections;
  // The button stays usable to the keyboard while it waits, so focus is not lost.
  const press = (run: () => void) => () => (busy === null ? run() : undefined);
  const open = press(() => void connect(connector));
  const action = connected ? 'Disconnect' : 'Connect';
  return (
    <li className={connectors.row}>
      <About connector={connector} connections={connections} />
      <span className={styles.actions}>
        {reconnect ? (
          <button
            type="button"
            className={`${ui.button} ${styles.action}`}
            aria-label={`Connect again to ${name}`}
            aria-disabled={busy !== null}
            onClick={open}
          >
            Connect again
          </button>
        ) : null}
        {/* One button that changes its words, so focus stays on it after disconnecting. */}
        <button
          key="toggle"
          type="button"
          className={`${ui.button} ${connected ? styles.quiet : ''} ${styles.action}`}
          aria-label={`${action} ${name}`}
          aria-busy={busy === id}
          aria-disabled={busy !== null}
          onClick={connected ? press(onLeave) : open}
        >
          {action}
        </button>
      </span>
    </li>
  );
}

interface LeaveQuestionProps {
  /** Null while nothing is asked. */
  connector: Connector | null;
  busy: boolean;
  onLeave: (connector: Connector) => void;
  onClose: () => void;
}

function LeaveQuestion({ connector, busy, onLeave, onClose }: LeaveQuestionProps): JSX.Element {
  return (
    <ConfirmDialog
      open={connector !== null}
      tone="danger"
      title={`Disconnect ${connector?.name ?? ''}?`}
      message="The names and links read from it are deleted here. Nothing changes in the account itself."
      confirmLabel="Disconnect"
      loading={busy}
      onConfirm={() => (connector === null ? undefined : onLeave(connector))}
      onClose={onClose}
    />
  );
}

interface OfferedProps {
  connections: Connections;
  onLeave: (connector: Connector) => void;
}

function Offered({ connections, onLeave }: OfferedProps): JSX.Element {
  const { connectors: css } = useLook();
  const { items } = connections;
  return (
    <>
      {/* In sight wherever a Connect button is, because pressing one is a yes to this. */}
      {items.every(({ connected }) => connected) ? null : (
        <p className={css.none}>{COACHES_LINE}</p>
      )}
      <ul className={css.list} aria-label="Connectors">
        {items.map((connector) => (
          <ConnectorRow
            key={connector.id}
            connector={connector}
            connections={connections}
            onLeave={() => onLeave(connector)}
          />
        ))}
      </ul>
    </>
  );
}

/** What the address says of the last sign-in, once: a reload or a bookmark does not repeat it. */
function useSaidOnce(name: string | undefined): string | null {
  // Kept: the page reads itself again, and its address then says nothing of it.
  const [said] = useState(name);
  useEffect(() => {
    if (said !== undefined) {
      // Null, not the state Next keeps there: only then does the router take the new address too.
      window.history.replaceState(null, '', window.location.pathname);
    }
  }, [said]);
  return said === undefined ? null : `${said} is connected.`;
}

type ConnectorsProps = Pick<SettingsProps, 'connectors' | 'justConnected'>;

/** The person's own accounts: connect one, see how it is doing, disconnect it. */
export function Connectors({ connectors, justConnected }: ConnectorsProps): JSX.Element {
  const { connectors: css } = useLook();
  const connections = useConnections(connectors);
  const news = useSaidOnce(justConnected);
  const [leaving, setLeaving] = useState<Connector | null>(null);
  const leave = async (connector: Connector): Promise<void> => {
    await connections.remove(connector);
    setLeaving(null);
  };
  return (
    <>
      <ConnectorNews connections={connections} news={news} />
      {connectors.length === 0 ? (
        <p className={css.none}>Your admin has not turned on any connectors yet.</p>
      ) : (
        <Offered connections={connections} onLeave={setLeaving} />
      )}
      <LeaveQuestion
        connector={leaving}
        busy={connections.busy !== null}
        onLeave={(connector) => void leave(connector)}
        onClose={() => setLeaving(null)}
      />
    </>
  );
}
