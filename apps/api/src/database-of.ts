import type { Database } from '@open-lms/db';
import { ApiError } from './errors.js';

// Declared with or without a database, so the route list is the same however the app starts.
export function databaseOf(options: { db?: Database | undefined }): () => Database {
  return () => {
    if (!options.db) {
      throw new ApiError('internal', 'Something went wrong', undefined, {
        cause: new Error('the app was created without a database'),
      });
    }
    return options.db;
  };
}
