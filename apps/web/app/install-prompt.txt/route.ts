import { installPrompt, plainText } from '../_site/docs/for-assistants';

export const dynamic = 'force-dynamic';
export const GET = (): Promise<Response> => plainText(installPrompt);
