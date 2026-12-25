import { type Database, type ScimActor } from '@open-lms/db';
import { type Log } from '../http/request-context.js';

export interface ScimContext {
  db: Database;
  actor: ScimActor;
  baseUrl: string;
  params: Record<string, string>;
  body: unknown;
  query: unknown;
  ifMatch?: string;
  log: Log;
}

export interface ScimApi {
  route(
    method: 'get' | 'post' | 'put' | 'patch' | 'delete',
    path: string,
    handler: (context: ScimContext) => unknown,
    status?: number,
  ): void;
}
