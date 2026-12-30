import type { NextApiRequest, NextApiResponse } from 'next';
import { answerLesson } from '../../../../../../app/learner-api/media/answer-video';

// The answer is a video, passed on as it comes: Next has nothing to read or to limit.
export const config = { api: { bodyParser: false, responseLimit: false } };

const one = (value: string | string[] | undefined): string =>
  typeof value === 'string' ? value : '';

export default async function handler(req: NextApiRequest, res: NextApiResponse): Promise<void> {
  const { courseId, itemId, file } = req.query;
  const at = { courseId: one(courseId), itemId: one(itemId) };
  // Two of them, or an empty one, is not the same as none: that is refused.
  await answerLesson(req, res, file === undefined ? at : { ...at, file: one(file) });
}
