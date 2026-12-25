import { type Database, type ScimActor } from '@open-lms/db';

export interface ScimContext {
  db: Database;
  actor: ScimActor;
  baseUrl: string;
  params: Record<string, string>;
  body: unknown;
  query: unknown;
  ifMatch?: string;
}

export interface ScimApi {
  route(
    method: 'get' | 'post' | 'put' | 'patch' | 'delete',
    path: string,
    handler: (context: ScimContext) => unknown,
    status?: number,
  ): void;
}
