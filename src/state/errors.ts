/** A request that failed. The status is 0 when nobody answered. */
export class ApiError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

/** What went wrong, for the user. What the app found out itself is said in plain words already. */
export function wordsFor(error: Error): string {
  if (error.name === 'QuotaExceededError') return 'There is not enough room left on this phone.';
  return error instanceof ApiError || error.constructor === Error ? error.message : 'Something went wrong. Close Tabiya, open it again and try once more.';
}
