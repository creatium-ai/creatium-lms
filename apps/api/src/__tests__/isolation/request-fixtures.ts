import { type Ask } from './two-organisations.js';
import { type Things } from './things.js';

type With = Ask['with'];

export const at =
  (path: (ids: Things) => string, body?: (ids: Things) => object, type?: string): With =>
  (ids) => ({ path: path(ids), ...(body && { body: body(ids) }), type });

export const LINK = { kind: 'link', url: 'https://learn.example.test/a' };
export const NEW_ITEM = { title: 'New', content: { ...LINK } };
export const PICTURE = { contentType: 'image/png', data: 'iVBORw0KGgo=' };
export const FILE = Buffer.from('not a zip');
// Only ever compared with the one on the attempt.
export const LAUNCH = '7d6f5c1e-3f0a-4c8e-9a51-0c2b4e8f1a90';
