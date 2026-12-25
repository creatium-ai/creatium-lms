'use client';

import { ChevronDownIcon, createIcon, GridIcon } from '@open-lms/maker-ui';
import { useId, useState, type JSX, type ReactNode } from 'react';
import type { SettingsProps } from '../types';
import { Connectors } from './Connectors';
import { McpConnections } from './McpConnections';
import { useLook } from './look';
import styles from './settings-groups.module.css';

const PlugIcon = createIcon('plug', 'M8 3v5m8-5v5M5 8h14M6 8v3a6 6 0 0 0 12 0V8m-6 9v4');

interface PanelProps {
  title: string;
  icon: JSX.Element;
  initialOpen?: boolean;
  children: ReactNode;
}

function Panel({ title, icon, initialOpen = false, children }: PanelProps): JSX.Element {
  const id = useId();
  const [open, setOpen] = useState(initialOpen);
  const { settings } = useLook();
  return (
    <section className={settings.group} aria-label={title}>
      <h2>
        <button
          type="button"
          className={styles.toggle}
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen(!open)}
        >
          {icon}
          {title}
          <ChevronDownIcon size={20} strokeWidth={1.7} />
        </button>
      </h2>
      <div id={id} hidden={!open} className={styles.body}>
        {children}
      </div>
    </section>
  );
}

/** Leave both panels mounted so closing one keeps pending requests and guide choices. */
export function SettingsGroups({
  connection,
  connectors,
  justConnected,
  showApps,
}: SettingsProps & { showApps: boolean }): JSX.Element {
  const { settings } = useLook();
  return (
    <div className={settings.groups}>
      {showApps && (
        <Panel
          title="Your apps"
          icon={<GridIcon size={22} strokeWidth={1.7} />}
          initialOpen={Boolean(justConnected)}
        >
          <Connectors connectors={connectors} justConnected={justConnected} />
        </Panel>
      )}
      {connection && (
        <Panel title="MCP connections" icon={<PlugIcon size={22} strokeWidth={1.7} />}>
          <McpConnections url={connection.url} providers={connection.providers} />
        </Panel>
      )}
    </div>
  );
}
