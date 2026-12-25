import { type Request } from 'express';
import { type Authenticate } from '../http/access.js';

// Known by the request itself, so nothing that a caller sends can ask for it.
const asked = new WeakSet<Request>();

/**
 * For the few routes an admin needs while their company is paused for a move. Everywhere else a
 * paused company is closed. Here only a paused one opens, and no other.
 */
export const forPausedCompany =
  (authenticate: Authenticate): Authenticate =>
  (req) => {
    asked.add(req);
    return authenticate(req);
  };

export const isForPausedCompany = (req: Request): boolean => asked.has(req);
