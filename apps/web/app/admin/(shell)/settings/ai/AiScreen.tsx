'use client';

import type { JSX } from 'react';
import { SettingsPageTop, SettingsStack } from '../../../_ui/settings';
import * as C from './_provider/copy';
import { ProviderSection, type AiProviderView } from './_provider/ProviderSection';

/** Whose AI the install uses. What a coach or roleplay may read is decided on its course's page. */
export function AiScreen({ provider }: { provider: AiProviderView }): JSX.Element {
  return (
    <SettingsStack>
      <SettingsPageTop entry={{ key: 'ai', label: C.TITLE }} fact={C.FACT} />
      <ProviderSection view={provider} />
    </SettingsStack>
  );
}
