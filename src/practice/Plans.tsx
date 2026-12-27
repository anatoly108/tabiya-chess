// What a lesson says about its line: the ideas of both sides, and how to go on after it.
import type { Lesson } from '../data/repertoire.ts';
import { Say } from '../ui/MoveName.tsx';
import { plansOf } from './heart.ts';

export function Plans({ lesson, watchOut = false }: { lesson: Lesson; /** Also what the user has to beware of. */ watchOut?: boolean }) {
  const { theirs, yours, watchOut: beware } = plansOf(lesson);
  return (
    <dl className="lesson-about">
      <dt>Their idea</dt>
      <dd><Say said={theirs} /></dd>
      <dt>Your idea</dt>
      <dd><Say said={yours} /></dd>
      {watchOut && beware && <><dt>Watch out</dt><dd><Say said={beware} /></dd></>}
    </dl>
  );
}

/** For the end of a line. */
export function GoingOn({ lesson }: { lesson: Lesson }) {
  const { next, watchOut } = plansOf(lesson);
  return (
    <dl className="lesson-about">
      <dt>How to go on</dt>
      <dd><Say said={next} /></dd>
      {watchOut && <><dt>Watch out</dt><dd><Say said={watchOut} /></dd></>}
    </dl>
  );
}
