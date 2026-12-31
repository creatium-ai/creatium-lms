import { generateKeyPairSync } from 'node:crypto';
import { pushSettings } from '../../config.js';
import { fcmClient } from '../fcm.js';

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
export { publicKey };
export const account = {
  client_email: 'sender@lilac.example.test',
  private_key: privateKey.export({ format: 'pem', type: 'pkcs8' }).toString(),
  project_id: 'lilac-school',
  token_uri: 'https://unused.example.test',
};
export const settings = pushSettings({ PUSH_FCM_KEY: JSON.stringify(account) })!;

export const origin = 'https://push.example.test';
export const authUrl = origin + '/token';
export const target = origin + '/v1/projects/lilac-school/messages:send';

interface Message {
  token: string;
  notification: { title: string };
  data: { path: string };
}

type Reply = (message: Message) => Response | Promise<Response>;

export function google(reply: Reply = () => Response.json({ name: 'sent' })) {
  const messages: Message[] = [];
  const assertions: string[] = [];
  const calls: Request[] = [];
  const request: typeof fetch = async (input, init) => {
    const call = new Request(input, init);
    calls.push(call);
    if (call.url === authUrl) {
      assertions.push(new URLSearchParams(await call.text()).get('assertion')!);
      return Response.json({ access_token: 'test-pass', expires_in: 3600 });
    }
    if (call.url !== target) {
      throw new Error('Unexpected address');
    }
    const { message } = (await call.json()) as { message: Message };
    messages.push(message);
    return reply(message);
  };
  const authorize = fcmClient(settings, { request, origin, authUrl });
  return { messages, assertions, calls, authorize };
}
