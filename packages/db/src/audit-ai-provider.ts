import { oneOf } from './audit-roles.js';
import { AI_KEY_PROVIDERS } from './schema/ai-provider.js';

const FIELDS = ['key', 'model', 'endpoint'] as const;
const SWITCHED = ['on', 'off'] as const;

interface OfProvider {
  provider: (typeof AI_KEY_PROVIDERS)[number];
}

/** The AI provider records: which provider, and what kind of thing changed. Never a value. */
export interface AiProviderDetails {
  'ai_provider.saved': OfProvider & { changed: (typeof FIELDS)[number][] };
  'ai_provider.removed': OfProvider;
  'ai_provider.chosen': OfProvider;
  /** Whether new courses get a made picture. */
  'ai_provider.new_course_pictures_set': { pictures: 'on' | 'off' };
  /** Whether learners may have a written lesson explained. */
  'ai_provider.lesson_explanations_set': { explanations: 'on' | 'off' };
}

const provider = (given: OfProvider): OfProvider => ({
  provider: oneOf(AI_KEY_PROVIDERS, given.provider, 'an AI provider'),
});

export const AI_PROVIDER_DETAILS = {
  'ai_provider.saved': (given: AiProviderDetails['ai_provider.saved']) => ({
    ...provider(given),
    changed: given.changed.map((field) => oneOf(FIELDS, field, 'a changed field')),
  }),
  'ai_provider.removed': provider,
  'ai_provider.chosen': provider,
  'ai_provider.new_course_pictures_set': ({
    pictures,
  }: AiProviderDetails['ai_provider.new_course_pictures_set']) => ({
    pictures: oneOf(SWITCHED, pictures, 'on or off'),
  }),
  'ai_provider.lesson_explanations_set': ({
    explanations,
  }: AiProviderDetails['ai_provider.lesson_explanations_set']) => ({
    explanations: oneOf(SWITCHED, explanations, 'on or off'),
  }),
};

const TARGET = 'ai_provider';
export const AI_PROVIDER_TARGETS: Record<keyof AiProviderDetails, string> = {
  'ai_provider.saved': TARGET,
  'ai_provider.removed': TARGET,
  'ai_provider.chosen': TARGET,
  'ai_provider.new_course_pictures_set': 'organisation',
  'ai_provider.lesson_explanations_set': 'organisation',
};
