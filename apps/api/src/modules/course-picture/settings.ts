import { type AiProviders } from '../ai-provider/settings.js';
import { type Env } from '../secrets/install-key.js';

const QUALITIES = ['low', 'medium', 'high'] as const;

/** How pictures are made on this server. Every company pays for its own, with its own key. */
export interface PictureSettings {
  model: string;
  quality: (typeof QUALITIES)[number];
  /** The most one company makes in 24 hours. */
  perDay: number;
}

export interface PictureMaker extends PictureSettings {
  ai: AiProviders;
}

// https://developers.openai.com/api/docs/guides/image-generation
export const PICTURE_DEFAULTS: PictureSettings = {
  model: 'gpt-image-2.6-sunburst',
  quality: 'medium',
  perDay: 50,
};

const MODEL = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;

function wrong(name: string, rule: string): Error {
  return new Error(`${name} must be ${rule} or left empty`);
}

/** Throws for a value that cannot be used: each picture costs a company money. */
export function pictureSettings(env: Env): PictureSettings {
  const model = env.COURSE_PICTURE_MODEL || PICTURE_DEFAULTS.model;
  if (!MODEL.test(model)) {
    throw wrong('COURSE_PICTURE_MODEL', 'the name of an OpenAI image model');
  }
  const asked = env.COURSE_PICTURE_QUALITY || PICTURE_DEFAULTS.quality;
  const quality = QUALITIES.find((known) => known === asked);
  if (!quality) {
    throw wrong('COURSE_PICTURE_QUALITY', QUALITIES.join(', '));
  }
  const limit = env.COURSE_PICTURES_PER_DAY || String(PICTURE_DEFAULTS.perDay);
  if (!/^\d{1,6}$/.test(limit)) {
    throw wrong('COURSE_PICTURES_PER_DAY', 'a whole number');
  }
  return { model, quality, perDay: Number(limit) };
}
