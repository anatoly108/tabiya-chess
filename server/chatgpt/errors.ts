import type { CoachErrorCode } from '../../shared/types.ts';

/** A failure the app knows how to explain. Provider details never leave the server. */
export class CoachError extends Error {
  readonly code: CoachErrorCode;
  constructor(code: CoachErrorCode) {
    super(code);
    this.name = 'CoachError';
    this.code = code;
  }
}

export function coachFailure(status: number, code?: string): CoachError {
  if (code === 'subscription_sharing_usage_limit_exceeded' || status === 429)
    return new CoachError('limit');
  if (code === 'subscription_sharing_user_not_eligible') return new CoachError('ineligible');
  if (code === 'subscription_sharing_invalid_user' || status === 401)
    return new CoachError('connect');
  if (code === 'subscription_sharing_unsupported_capability' || code === 'model_not_found')
    return new CoachError('model');
  return new CoachError('unavailable');
}

export const asCoachError = (error: unknown): CoachError =>
  error instanceof CoachError ? error : new CoachError('unavailable');
