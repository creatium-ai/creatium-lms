import { CAPTIONS_MEDIA_TYPE, type CaptionLanguage } from '@open-lms/contracts';
import { expect, type APIRequestContext } from '@playwright/test';
import { MOCK_API_PORT } from '../mock-api/personas';

/** Someone else adds captions to a video, or puts others in place of those it has. */
export async function captionElsewhere(
  request: APIRequestContext,
  token: string,
  { videoId, language, text }: { videoId: string; language: CaptionLanguage; text: string },
): Promise<void> {
  const url = `http://localhost:${MOCK_API_PORT}/videos/${videoId}/captions/${language}`;
  const response = await request.put(url, {
    headers: { authorization: `Bearer ${token}`, 'content-type': CAPTIONS_MEDIA_TYPE },
    data: Buffer.from(`1\n00:00:01,000 --> 00:00:02,000\n${text}\n`),
  });
  expect(response.ok(), 'mock API saved the captions').toBe(true);
}
