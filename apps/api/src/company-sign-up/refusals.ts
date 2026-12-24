import { ApiError } from '../errors.js';

export const taken = (slug: string) =>
  new ApiError('conflict', 'That company address is taken.', [
    { path: 'body.slug', message: slug },
  ]);

export const companiesFull = () =>
  new ApiError('conflict', 'This site cannot accept more companies.', [
    { path: 'companies', message: 'full' },
  ]);
