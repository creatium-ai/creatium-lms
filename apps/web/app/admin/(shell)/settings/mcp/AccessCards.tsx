'use client';

import type { McpSettings } from '@open-lms/contracts';
import { SectionCard, Switch } from '@open-lms/maker-ui';
import { useId, useState, type JSX } from 'react';
import { Fold, Folds, Lead } from '../../../_ui/Fold';
import { ProviderLogo } from '../ai/_provider/ProviderLogo';
import { Copyable } from '../sign-in/_screen/Copyable';
import * as S from './AccessCards.styles';
import { LABELS, type Preferences, type Setting } from './preferences';

// Each assistant under the mark of the company that makes it.
const TOOLS = [
  { tool: 'chatgpt', maker: 'openai' },
  { tool: 'claude', maker: 'anthropic' },
] as const;

const isActive = ({ serverEnabled, enabled }: McpSettings): boolean => serverEnabled && enabled;

function ConnectionLink({ url }: { url: string }): JSX.Element {
  const [failed, setFailed] = useState(false);
  return (
    <Folds>
      <Fold title="Connection link">
        <Lead>Give this to learners. Assistants can read their learning, never change it.</Lead>
        <div>
          <Copyable
            label="Link"
            value={url}
            copy="Copy link"
            onError={() => setFailed(true)}
            onCopied={() => setFailed(false)}
          />
          {failed ? <S.Small role="alert">Select the link and copy it manually.</S.Small> : null}
        </div>
      </Fold>
    </Folds>
  );
}

/** Why the switches cannot be used now. Nothing is said while they can. */
function blockedBy({ serverEnabled, enabled }: McpSettings): string | null {
  if (!serverEnabled) {
    return 'Turned off on this server. Ask the person who runs it.';
  }
  return enabled ? null : 'Turn this on to use ChatGPT or Claude.';
}

interface ToggleProps {
  state: Preferences;
  setting: Setting;
  /** The line that says why the switch is blocked. */
  reasonId?: string;
}

function Toggle({ state, setting, reasonId }: ToggleProps): JSX.Element {
  const { current, busy, error, setAsked } = state;
  const active = isActive(current);
  const blocked = setting === 'enabled' ? !current.serverEnabled : !active;
  return (
    <Switch
      aria-label={LABELS[setting]}
      aria-describedby={blocked ? reasonId : undefined}
      checked={active && current[setting]}
      disabled={busy || !!error || blocked}
      onChange={() => setAsked(setting)}
    />
  );
}

/** One switch for all assistants and one for each, then the link that connects them. */
export function AccessCards(state: Preferences): JSX.Element {
  const { current, error } = state;
  const reasonId = useId();
  const reason = blockedBy(current);
  return (
    <S.Access>
      <SectionCard
        title={LABELS.enabled}
        actions={<Toggle state={state} setting="enabled" reasonId={reasonId} />}
        description={reason ? <span id={reasonId}>{reason}</span> : null}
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
      {isActive(current) && !error && current.url ? <ConnectionLink url={current.url} /> : null}
    </S.Access>
  );
}
