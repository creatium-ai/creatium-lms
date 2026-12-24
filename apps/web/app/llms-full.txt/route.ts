import { plainText } from '../_site/docs/for-assistants';
import { allMarkdown } from '../_site/docs/library';

export const dynamic = 'force-dynamic';
export const GET = (): Promise<Response> => plainText(allMarkdown);
