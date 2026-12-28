import type { McpSettings } from '@open-lms/contracts';
import { isOn, isSetting, LABELS, type Switched } from './preferences';

const providers = ['chatgpt', 'claude'] as const;

/** What the change means for people, asked before it is made. */
export function consequence(key: Switched, current: McpSettings): string {
  const on = !isOn(current, key);
  if (!isSetting(key)) {
    return on
      ? 'Each person gets only what their role allows.'
      : 'Nobody can use these tools through an assistant.';
  }
  if (key === 'enabled') {
    const restored = providers.filter((id) => current[id]).map((id) => LABELS[id]);
    return on
      ? (restored.join(' and ') || 'Neither') + ' will regain access.'
      : 'Both will lose access. Your choice for each will be kept.';
  }
  if (key === 'write') {
    return on
      ? 'People who manage courses can ask an assistant to start a course or to change one. A person still publishes it, and what is asked for in a published course waits until a person applies it. Anyone already connected has to connect again.'
      : 'Assistants will only read. Drafts they made or changed stay as they are, and a person can still decide on what waits in a course.';
  }
  return on
    ? `People can use ${LABELS[key]} for what their role allows, after signing in and giving consent.`
    : `People will lose access through ${LABELS[key]}.`;
}
