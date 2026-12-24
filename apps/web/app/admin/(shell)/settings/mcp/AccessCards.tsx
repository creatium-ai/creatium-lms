'use client';

import type { McpSettings } from '@open-lms/contracts';
import { Lozenge, SectionCard, Switch } from '@open-lms/maker-ui';
import { useId, useState } from 'react';
import { ProviderLogo } from '../ai/_provider/ProviderLogo';
import { Copyable } from '../sign-in/_screen/Copyable';
import * as S from './AccessCards.styles';
import { LABELS, type Preferences, type Setting } from './preferences';

// Each assistant under the mark of the company that makes it.
const TOOLS = [
  { tool: 'chatgpt', maker: 'openai' },
  { tool: 'claude', maker: 'anthropic' },
] as const;
type ToolProps = (typeof TOOLS)[number] & { state: Preferences };

function ConnectionUrl({ url }: { url: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <div>
      <Copyable
        label="MCP connection URL"
        value={url}
        copy="Copy URL"
        onError={() => setFailed(true)}
        onCopied={() => setFailed(false)}
      />
      {failed ? <S.Small role="alert">Select the URL and copy it manually.</S.Small> : null}
    </div>
  );
}

/** Why nobody can switch a tool now, whatever its own choice is. */
function blockedBy({ serverEnabled, enabled }: McpSettings): string | null {
  if (!serverEnabled) {
    return 'Turned off on this server.';
  }
  return enabled ? null : 'Turn on Organisation access first.';
}

function switchFor({ current, busy, error, setAsked }: Preferences) {
  const active = current.serverEnabled && current.enabled;
  return (key: Setting, reasonId?: string) => {
    const on = active && current[key];
    return (
      <S.Toggle>
        <span aria-hidden="true">{on ? 'On' : 'Off'}</span>
        <Switch
          aria-label={LABELS[key]}
          aria-describedby={reasonId}
          checked={on}
          disabled={busy || !!error || !current.serverEnabled || (!active && key !== 'enabled')}
          onChange={() => setAsked(key)}
        />
      </S.Toggle>
    );
  };
}

function ToolCard({ tool, maker, state }: ToolProps) {
  const reasonId = useId();
  const reason = blockedBy(state.current);
  return (
    <S.ToolCard>
      <S.Tile>
        <ProviderLogo provider={maker} />
      </S.Tile>
      <S.Text>
        <S.Name>{LABELS[tool]}</S.Name>
        <S.Small>
          Allow learners to connect {LABELS[tool]}.{reason ? ' ' : null}
          {reason ? <span id={reasonId}>{reason}</span> : null}
        </S.Small>
      </S.Text>
      {switchFor(state)(tool, reason ? reasonId : undefined)}
    </S.ToolCard>
  );
}

/** Access for everyone with the address to connect, then a card for each assistant. */
export function AccessCards(state: Preferences) {
  const { current } = state;
  const active = current.serverEnabled && current.enabled;
  const button = switchFor(state);
  return (
    <S.Access>
      <SectionCard
        title={
          <>
            Organisation access <Lozenge tone="neutral">Read only</Lozenge>
          </>
        }
        actions={button('enabled')}
        description={
          current.serverEnabled
            ? 'Allow learners to connect external tools to their LMS account.'
            : 'MCP is unavailable on this server. Contact the deployment administrator.'
        }
      >
        {active && !state.error && current.url ? <ConnectionUrl url={current.url} /> : null}
      </SectionCard>
      <S.Tools>
        {TOOLS.map((tool) => (
          <ToolCard key={tool.tool} {...tool} state={state} />
        ))}
      </S.Tools>
    </S.Access>
  );
}
