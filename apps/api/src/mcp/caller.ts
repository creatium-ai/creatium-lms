import { type Request, type Response } from 'express';
import { type Principal } from '../auth/principal.js';
import { type Log } from '../http/request-context.js';

/** The signed-in person behind one /mcp request, and that request. */
export interface Caller {
  principal: Principal;
  req: Request;
  res: Response;
  log: Log;
  /** The `WWW-Authenticate` value that says where to sign in, and what to ask for. */
  challenge: string;
}
