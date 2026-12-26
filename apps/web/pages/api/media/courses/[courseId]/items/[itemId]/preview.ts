import type { NextApiRequest, NextApiResponse } from 'next';
import { answerPreview } from '../../../../../../../app/learner-api/media/answer-video';

// The answer is a video, passed on as it comes: Next has nothing to read or to limit.
export const config = { api: { bodyParser: false, responseLimit: false } };

export default async function handler(req: NextApiRequest, res: NextApiResponse): Promise<void> {
  const { courseId, itemId } = req.query;
  await answerPreview(req, res, { courseId: String(courseId), itemId: String(itemId) });
}
