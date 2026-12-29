import { type Express } from 'express';
import { connect, type Connected } from './mcp-client.js';

async function withClient<T>(
  app: Express,
  token: string,
  use: (client: Connected['client']) => Promise<T>,
): Promise<T> {
  const { client, close } = await connect(app, token);
  try {
    return await use(client);
  } finally {
    await close();
  }
}

/** The tools an assistant is offered for this person. */
export const toolsOf = (app: Express, token: string) =>
  withClient(app, token, async (client) => (await client.listTools()).tools);

export interface Asked {
  failed: boolean;
  text: string;
}

/** One tool called for this person, as an assistant does it. */
export const ask = (
  app: Express,
  token: string,
  name: string,
  args: Record<string, unknown> = {},
): Promise<Asked> =>
  withClient(app, token, async (client) => {
    const result = await client.callTool({ name, arguments: args });
    const [{ text }] = result.content as { text: string }[];
    return { failed: !!result.isError, text };
  });
