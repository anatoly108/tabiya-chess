// The coach thinks on the ChatGPT plan of whoever uses the app. A website has none, so in the demo it says
// once more what it said in the app about the same position (scripts/record-coach.ts).
import * as recorded from './answers.json';
import { firstDay } from './kept.ts';

export type Recorded = {
  /** The conversation it belongs to: a position and the move played there, or "you". */
  about: string;
  question: string;
  answer: string;
  /** The day it was given. */
  on: string;
  /** Where to ask it, and what that is called. */
  to: string;
  name: string;
};

// One by one, so that no other build of the app has them in it.
export const model: string = recorded.model;
export const answers: Recorded[] = recorded.answers;

/** A position is the same whether it comes up in a review or in practice. */
export const answersOn = (threadKey: string) => answers.filter(({ about }) => threadKey === about || threadKey.endsWith(`|${about}`));

const DATE = /\b\d{1,2} (?:January|February|March|April|May|June|July|August|September|October|November|December)\b/g;

/** Sam's games are always from the weeks before the first visit, so the days an answer speaks of move along. */
export function answerFor(first: string, { answer, on }: Pick<Recorded, 'answer' | 'on'>): string {
  const later = Date.parse(first) - Date.parse(on);
  return answer.replace(DATE, (date) =>
    new Date(Date.parse(`${date} ${on.slice(0, 4)} UTC`) + later).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' }),
  );
}

/** Letters that appear with every frame. */
const PACE = 9;

/** Says a recorded answer the way it came, a little at a time. */
export async function recite(threadKey: string, question: string, onText: (text: string) => void, signal: AbortSignal): Promise<string> {
  const answer = answerFor(await firstDay(), answersOn(threadKey).find((one) => one.question === question)!);
  for (let end = PACE; end < answer.length; end += PACE) {
    // No frames come while the page is in the background.
    await new Promise((resolve) => setTimeout(resolve, 16));
    signal.throwIfAborted();
    onText(answer.slice(0, end));
  }
  return answer;
}
