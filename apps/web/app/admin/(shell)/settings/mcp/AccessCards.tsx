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

function ConnectionLink({ current, url }: { current: McpSettings; url: string }): JSX.Element {
  const [failed, setFailed] = useState(false);
  return (
    <Folds>
      <Fold title="Connection link">
        <Lead>
          Give this to learners. Assistants can read their learning, never change it.
          {current.serverWrites && current.write
            ? ' For people who manage courses, they can also create drafts.'
            : null}
        </Lead>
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

const TURN_ON_FIRST = 'Turn this on to use ChatGPT or Claude.';

const DRAFTS =
  'For people who manage courses. Someone still checks and publishes each one. With Creatium connected, they can also spend its tokens, and it puts each lesson at an open link before anyone checks it.';

/** Why assistants cannot be allowed to create drafts here, though they may read. */
function draftsBlockedBy({ enabled, serverWrites }: McpSettings): string | null {
  if (!enabled) {
    return 'Turn on assistants first.';
  }
  return serverWrites ? null : 'Not set up on this server. Ask the person who runs it.';
}

function isBlocked(setting: Setting, current: McpSettings): boolean {
  if (setting === 'write') {
    return draftsBlockedBy(current) !== null;
  }
  return setting !== 'enabled' && !current.enabled;
}

interface ToggleProps {
  state: Preferences;
  setting: Setting;
  /** The line that says why the switch is blocked. */
  reasonId?: string;
}

function Toggle({ state, setting, reasonId }: ToggleProps): JSX.Element {
  const { current, busy, error, setAsked } = state;
  const blocked = isBlocked(setting, current);
  return (
    <Switch
      aria-label={LABELS[setting]}
      aria-describedby={blocked ? reasonId : undefined}
      checked={setting === 'enabled' ? current.enabled : !blocked && current[setting]}
      disabled={busy || !!error || blocked}
      onChange={() => setAsked(setting)}
    />
  );
}

/** Off until an admin asks for it: reading and making things are two decisions. */
function DraftsCard({ state }: { state: Preferences }): JSX.Element {
  const reasonId = useId();
  return (
    <SectionCard
      title={LABELS.write}
      actions={<Toggle state={state} setting="write" reasonId={reasonId} />}
      description={<span id={reasonId}>{draftsBlockedBy(state.current) ?? DRAFTS}</span>}
    />
  );
}

/** One switch for all assistants and one for each, one for making drafts, then the link that connects them. */
export function AccessCards(state: Preferences): JSX.Element {
  const { current, error } = state;
  const reasonId = useId();
  return (
    <S.Access>
      <SectionCard
        title={LABELS.enabled}
        actions={<Toggle state={state} setting="enabled" />}
        description={current.enabled ? null : <span id={reasonId}>{TURN_ON_FIRST}</span>}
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
      <DraftsCard state={state} />
      {current.enabled && !error && current.url ? (
        <ConnectionLink current={current} url={current.url} />
      ) : null}
    </S.Access>
  );
}
