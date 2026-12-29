import { type AiProviderId } from '@open-lms/contracts';
import { findAiKey, type Database } from '@open-lms/db';
import { AiProviderError, callProvider } from './call.js';
import { TEXT_PROVIDERS } from './providers.js';
import { ownerOf, type AiProviders } from './settings.js';

const TIMEOUT_MS = 120_000;
const MAX_TOKENS = 16_000;

export interface GenerateTextInput {
  system?: string;
  prompt: string;
  maxTokens?: number;
}

export interface GeneratedText {
  text: string;
  provider: AiProviderId;
  model: string;
}

type Services = { db: Database; ai: AiProviders };

// Text may be about a learner. The server must allow it to leave.
function textKey({ db, ai }: Services, organisationId: string) {
  return ai.status === 'ready' && ai.box && !ai.noLearnerData
    ? findAiKey(db, organisationId)
    : undefined;
}

export async function canGenerateText(
  services: Services,
  organisationId: string,
): Promise<boolean> {
  const saved = await textKey(services, organisationId);
  return !!saved && services.ai.box?.knows(saved) === true;
}

/**
 * Text from the provider this organisation has in use. Every AI feature calls this, so none
 * handles a key. Throws `AiProviderError`, whose `reason` says why there is no text.
 */
export async function generateText(
  services: Services,
  organisationId: string,
  { system, prompt, maxTokens = MAX_TOKENS }: GenerateTextInput,
): Promise<GeneratedText> {
  const { box, fetch } = services.ai;
  const saved = await textKey(services, organisationId);
  if (!saved || !box) {
    throw new AiProviderError('not_set_up');
  }
  const { provider, model, endpoint } = saved;
  const key = box.open(saved, ownerOf(saved));
  if (key === undefined) {
    throw new AiProviderError('key_unreadable');
  }
  const request = {
    model,
    key,
    endpoint,
    system,
    prompt,
    maxTokens: Math.min(maxTokens, MAX_TOKENS),
  };
  const answer = await callProvider(provider, request, { timeoutMs: TIMEOUT_MS, fetch });
  const text = TEXT_PROVIDERS[provider].read(answer);
  if (text === undefined) {
    throw new AiProviderError('no_answer');
  }
  return { text, provider, model };
}
