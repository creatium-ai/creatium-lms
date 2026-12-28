import type { Authenticate } from '../../http/route.js';
import type { AssistantAccess } from '../access.js';

/** For transport and route tests that inject their own authenticated principal. */
export function testAccess(authenticate: Authenticate): AssistantAccess {
  return {
    name: 'Your LMS',
    resource: 'https://learn.example.test/mcp',
    issuer: 'https://issuer.example.test',
    writes: false,
    edits: false,
    authenticate,
  };
}
