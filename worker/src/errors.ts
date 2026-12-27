import type { FieldErrors } from '../../shared/schema.ts';

type Status = 400 | 401 | 403 | 404 | 409 | 413 | 415 | 422 | 429 | 503;

/** An error the caller may see. Anything else becomes a plain 500. */
export class ApiError extends Error {
  constructor(readonly status: Status, readonly code: string, message: string, readonly fields?: FieldErrors) {
    super(message);
  }
}

export const notFound = () => new ApiError(404, 'not_found', 'This item was not found.');
export const now = () => new Date().toISOString();

export const log = (event: string, details: Record<string, unknown>) => console.log(JSON.stringify({ event, ...details }));
