import { z } from 'zod';
import { AiProviderError, postToProvider } from '../ai-provider/call.js';
import { type PictureMaker } from './settings.js';

// The guide says that a complex one may take two minutes.
export const PICTURE_TIMEOUT_MS = 150_000;
/** Three to two. */
const SIZE = '1536x1024';
// Far more than a picture of this size takes. More than that is not one.
const MOST_BASE64 = 24 * 1024 ** 2;

const Answer = z.object({
  data: z.tuple([z.object({ b64_json: z.base64().min(1).max(MOST_BASE64) })]),
});

/** One picture from OpenAI, as it sent it. https://developers.openai.com/api/reference/resources/images/methods/generate */
export async function openAiPicture(
  { ai, model, quality }: PictureMaker,
  key: string,
  prompt: string,
): Promise<Buffer> {
  const body = {
    ...{ model, prompt, quality, n: 1, size: SIZE },
    ...{ output_format: 'webp', output_compression: 90, background: 'opaque' },
  };
  const answer = await postToProvider(
    {
      url: 'https://api.openai.com/v1/images/generations',
      headers: { authorization: `Bearer ${key}` },
      body,
    },
    { timeoutMs: PICTURE_TIMEOUT_MS, maxAnswerBytes: MOST_BASE64 + 65536, fetch: ai.fetch },
  );
  const { data } = Answer.safeParse(answer);
  if (!data) {
    throw new AiProviderError('no_answer');
  }
  return Buffer.from(data.data[0].b64_json, 'base64');
}
