'use client';

import { McpProvider, type McpSettings } from '@open-lms/contracts';
import { SectionCard, Switch } from '@open-lms/maker-ui';
import { useId, type JSX } from 'react';
import { ProviderLogo } from '../ai/_provider/ProviderLogo';
import { ConnectCard } from '../../../../_mcp/ConnectCard';
import * as S from './AccessCards.styles';
import { LABELS, type Preferences, type Setting } from './preferences';

// Each assistant under the mark of the company that makes it.
const TOOLS = [
  { tool: 'chatgpt', maker: 'openai' },
  { tool: 'claude', maker: 'anthropic' },
] as const;

/** The link stands where nothing hides it, and goes with the last assistant that is on. */
function Connect({ current }: { current: McpSettings }): JSX.Element | null {
  const { enabled, url } = current;
  const assistants = McpProvider.options.filter((one) => current[one]);
  const groups = current.groups?.filter(({ on }) => on);
  return enabled && url && assistants.length > 0 ? (
    <ConnectCard view="company" url={url} assistants={assistants} groups={groups} />
  ) : null;
}

interface ToggleProps {
  state: Preferences;
  setting: Setting;
  /** The line that says why the switch is blocked. */
  reasonId?: string;
}

function Toggle({ state, setting, reasonId }: ToggleProps): JSX.Element {
  const { current, busy, error, setAsked } = state;
  const blocked = setting !== 'enabled' && !current.enabled;
  return (
    <Switch
      aria-label={LABELS[setting]}
      aria-describedby={blocked ? reasonId : undefined}
      checked={current.enabled && current[setting]}
      disabled={busy || !!error || blocked}
      onChange={() => setAsked(setting)}
    />
  );
}

/** One switch for all assistants and one for each, then the link that connects them. */
export function AccessCards(state: Preferences): JSX.Element {
  const { current, error } = state;
  const reasonId = useId();
  return (
    <S.Access>
      <SectionCard
        title={LABELS.enabled}
        actions={<Toggle state={state} setting="enabled" />}
        description={
          current.enabled ? null : <span id={reasonId}>Turn this on to use ChatGPT or Claude.</span>
        }
      >
        <S.Tools>
          {TOOLS.map(({ tool, maker }) => (
            <S.Tool key={tool}>
              <S.Tile>
                <ProviderLogo provider={maker} />
              </S.Tile>
              <S.Name>{LABELS[tool]}</S.Name>
              <Toggle state={state} setting={tool} reasonId={reasonId} />
            </S.Tool>
          ))}
        </S.Tools>
      </SectionCard>
      {error ? null : <Connect current={current} />}
    </S.Access>
  );
}
