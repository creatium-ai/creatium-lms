'use client';

import { McpProvider, type McpSettings } from '@open-lms/contracts';
import { SectionCard } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { ProviderLogo } from '../ai/_provider/ProviderLogo';
import { ConnectCard } from '../../../../_mcp/ConnectCard';
import * as S from './AccessCards.styles';
import { LABELS, type Preferences } from './preferences';
import { Toggle } from './Toggle';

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

/** One switch for all assistants and one for each, then the link that connects them. */
export function AccessCards(state: Preferences): JSX.Element {
  const { current, error, reasonId } = state;
  return (
    <>
      <SectionCard
        title={LABELS.enabled}
        actions={<Toggle state={state} of="enabled" />}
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
              <Toggle state={state} of={tool} />
            </S.Tool>
          ))}
        </S.Tools>
      </SectionCard>
      {error ? null : <Connect current={current} />}
    </>
  );
}
