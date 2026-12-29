import 'server-only';
import {
  AiCheckResult,
  AiProviderSettings,
  type AiProviderBody,
  type AiProviderId,
  type SeenTime,
} from '@open-lms/contracts';
import { callAdminApi, telling, type ApiResult, type ApiSession, type Told } from './admin-call';

const PATH = '/admin/ai-provider';
const shape = AiProviderSettings;
type Settings = Promise<ApiResult<AiProviderSettings>>;

/** The four providers, which one is in use, and which have a key. Never a key. */
export const fetchAiProviders = (session?: ApiSession): Settings =>
  callAdminApi({ path: PATH, shape }, session);

export const saveAiProvider = (
  provider: AiProviderId,
  body: AiProviderBody,
  session?: ApiSession,
): Settings => callAdminApi({ method: 'PUT', path: `${PATH}/${provider}`, body, shape }, session);

/** Removes the key that was seen, and not one that took its place since. */
export const removeAiProvider = (
  provider: AiProviderId,
  seenChangedAt: SeenTime,
  session?: ApiSession,
): Settings => {
  const path = `${PATH}/${provider}?${new URLSearchParams({ seenChangedAt })}`;
  return callAdminApi({ method: 'DELETE', path, shape }, session);
};

export const chooseAiProvider = (provider: AiProviderId, session?: ApiSession): Settings =>
  callAdminApi({ method: 'POST', path: `${PATH}/${provider}/use`, shape }, session);

/**
 * Has the API ask the provider for a word or two with this key and model. Saves nothing.
 * `too_many`: it did so too often in the last minute.
 */
export const checkAiProvider = (
  provider: AiProviderId,
  body: AiProviderBody,
  session?: ApiSession,
): Promise<Told<AiCheckResult, 'too_many'>> =>
  telling(
    { method: 'POST', path: `${PATH}/${provider}/check`, body, shape: AiCheckResult },
    'too_many_requests',
    'too_many',
    session,
  );
