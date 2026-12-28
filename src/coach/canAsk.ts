import { answersOn } from '../demo/coach.ts';
import { DEMO } from '../demo/here.ts';
import { PHONE } from '../phone/here.ts';
import { contextKey, type CoachContext } from './facts.ts';

/** Whether to offer the coach there. The phone has none, and the demo only knows what was asked before. */
export const canAsk = (context: CoachContext): boolean => !PHONE && (!DEMO || answersOn(contextKey(context)).length > 0);
