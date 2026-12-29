import { IncomingMessage, ServerResponse } from 'node:http';
import { Socket } from 'node:net';
import { type Express } from 'express';

/** Exercise the real Express stack without listening on a port. */
export async function localRequest(
  app: Express,
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = {},
) {
  const socket = new Socket();
  Object.defineProperty(socket, 'remoteAddress', { value: '127.0.0.1' });
  const req = new IncomingMessage(socket);
  req.method = method.toUpperCase();
  req.url = path;
  req.headers.host = 'lms.example.test';
  if (body !== undefined) {
    const bytes = Buffer.isBuffer(body) ? body : Buffer.from(JSON.stringify(body));
    req.headers['content-type'] = 'application/json';
    req.headers['content-length'] = String(bytes.length);
    req.push(bytes);
  }
  for (const [name, value] of Object.entries(headers)) {
    req.headers[name.toLowerCase()] = value;
  }
  req.complete = true;
  req.push(null);
  const res = new ServerResponse(req);
  const result = await new Promise<unknown>((resolve) => {
    res.end = (chunk: unknown) => {
      resolve(chunk);
      res.emit('finish');
      res.emit('close');
      return res;
    };
    app(req, res);
  });
  const data: unknown =
    result && String(res.getHeader('content-type')).includes('json')
      ? JSON.parse(String(result))
      : result;
  return { status: res.statusCode, body: data, headers: res.getHeaders() };
}
