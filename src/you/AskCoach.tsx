import { useMemo, useState } from 'react';
import type { DoneExercise, Mistake } from '../../shared/types.ts';
import { Conversation, Paragraphs } from '../coach/CoachPanel.tsx';
import type { Topic } from '../coach/store.ts';
import { termsIn } from '../data/terms.ts';
import { VIDEOS, urlOf } from '../data/videos.ts';
import { VideoLink } from '../learn/Videos.tsx';
import { CAUSES } from '../review/slips.ts';
import { useLibrary } from '../state/library.ts';
import { useSettings } from '../state/settings.ts';
import { Link } from '../ui/bits.tsx';
import { MoveName, Say, usePointed } from '../ui/MoveName.tsx';
import { ADVICE } from './advice.ts';
import { EXERCISES, INSTRUCTIONS, momentAt, momentsIn, notesOn, questionsOn, readAnswer, type Exercise } from './coach.ts';
import { deckId, toAnswer, toFix } from './decks.ts';
import { Example } from './Example.tsx';
import type { Report, Seen } from './report.ts';

/** The exercises made from the user's own mistakes, as far as there are any. */
const ownExercises = (report: Report, mistakes: readonly Mistake[], longest: number): Exercise[] =>
  report.causes.flatMap(({ id: cause }) => {
    const name = ADVICE[cause].name.toLowerCase();
    const answers = toAnswer(report, cause, longest).length;
    const fixes = toFix(report, cause, mistakes, longest).length;
    return [
      ...(answers ? [{ cause, name: `Find their answer: ${name}`, about: `${answers} of these moments with the board turned round, to find what the opponent could have played.`, to: `/practice/${deckId({ way: 'answer', cause })}` }] : []),
      ...(fixes ? [{ cause, name: `Find the better move: ${name}`, about: `${fixes} of these moments, to play them better this time.`, to: `/practice/${deckId({ way: 'fix', cause })}` }] : []),
    ];
  });

const practice = (done: readonly DoneExercise[]) =>
  done.length ? `Practice in this app so far: ${done.length} different exercises finished, ${done.filter(({ outcome }) => outcome === 'clean').length} of them without help the last time.` : 'The student has not finished any exercises in this app yet.';

/** Questions about the user's games as a whole. */
export function AskCoach({ report }: { report: Report }) {
  const { mistakes, done } = useLibrary();
  const longest = useSettings((s) => s.settings.mateLimit);
  const topic: Topic = {
    instructions: INSTRUCTIONS,
    about: 'my games',
    facts: async () => notesOn(report, ownExercises(report, mistakes, longest), practice(done)),
  };
  return (
    <section>
      <header>
        <h2>Ask the coach</h2>
        <small>It knows everything on this page, and answers with exercises to open and moments from your games.</small>
      </header>
      <div className="sheet">
        <Conversation
          threadKey="you"
          topic={topic}
          questions={questionsOn(report)}
          placeholder="Ask anything about your games"
          show={(answer) => <PlanAnswer text={answer} report={report} />}
          onPage
        />
      </div>
    </section>
  );
}

/** Addresses an answer may link to. */
const OPEN = new Set([...EXERCISES.map(({ to }) => to), ...CAUSES.flatMap((cause) => [`/practice/fix-${cause}`, `/practice/answer-${cause}`])]);

/** An answer with links to exercises, and with the moments it speaks of on small boards, which play the moves it names. */
function PlanAnswer({ text, report }: { text: string; report: Report }) {
  /** The moment whose link is being pointed at. */
  const [pointed, setPointed] = useState<Seen | null>(null);
  const move = usePointed((s) => s.move);
  const moments = useMemo(() => momentsIn(text, report), [text, report]);
  return (
    <div className="plan">
      <Paragraphs text={text}>
        {(paragraph) =>
          readAnswer(paragraph, report).map((part, i, all) => {
            if (typeof part === 'string') return <Say key={i} said={part} seen={all.slice(0, i).flatMap((earlier) => (typeof earlier === 'string' ? termsIn(earlier) : []))} board={false} />;
            if ('uci' in part) return <MoveName key={i} move={{ fen: part.before, uci: part.uci }}>{part.text}</MoveName>;
            if (OPEN.has(part.to)) return <Link key={i} to={part.to}>{part.text}</Link>;
            const video = VIDEOS.find((one) => urlOf(one) === part.to);
            if (video) return <VideoLink key={i} video={video}>{part.text}</VideoLink>;
            const moment = momentAt(part.to, report);
            return moment ? <Link key={i} to={moment.path} onPointing={(on) => setPointed(on ? moment.slip : null)}>{part.text}</Link> : part.text;
          })
        }
      </Paragraphs>
      {moments.size > 0 && (
        <div className="tiles">
          {[...moments].map(([slip, positions]) => <Example key={`${slip.game.id} ${slip.ply}`} slip={slip} on={slip === pointed} named={move && positions.has(move.before) ? move : null} />)}
        </div>
      )}
    </div>
  );
}
