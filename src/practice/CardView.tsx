import { ArrowRight, ChevronLeft, Lightbulb, Sparkles } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode, type RefObject } from 'react';
import type { Mistake } from '../../shared/types.ts';
import { inWords, opposite, turnOf } from '../chess/core.ts';
import { fenAt } from '../chess/game.ts';
import { importPgn } from '../chess/pgn.ts';
import type { CoachContext } from '../coach/facts.ts';
import { PHONE } from '../phone/here.ts';
import type { Review } from '../review/analyse.ts';
import { sentences, whatWentWrong } from '../review/explain.ts';
import { api } from '../state/api.ts';
import { ApiError, wordsFor } from '../state/errors.ts';
import { useGames, useLibrary } from '../state/library.ts';
import { useSettings } from '../state/settings.ts';
import { Link, dayWithin, toast } from '../ui/bits.tsx';
import { MoveName, Say, type Said } from '../ui/MoveName.tsx';
import { byFinger } from '../ui/touch.ts';
import { ExerciseStage } from './ExerciseStage.tsx';
import { due, keyOf, patternOf, positionOf, solves, type Card, type EventMoment } from './cards.ts';
import { mistakeExercise, type Exercise } from './exercise.ts';
import { puzzleExercise } from './patterns.ts';
import { useExercise, type Ended } from './useExercise.ts';

/** One exercise: from the user's own games, about a pattern, or from a tournament. */
export function CardView({
  card,
  title,
  back,
  place,
  last,
  before,
  ended,
  slipped = false,
  begun,
  onSlip,
  onResult,
  onNext,
  onPrevious,
}: {
  card: Card;
  title: string;
  /** Where the arrow next to the title leads. */
  back: string;
  /** Where this one stands among the others. */
  place: ReactNode;
  last: boolean;
  /** It was played before: a moment ago in the same sitting, or some other time. */
  before?: 'now' | 'earlier' | undefined;
  /** How it ended the last time, when the user comes back to it. */
  ended?: Ended | null | undefined;
  /** It was left after a wrong move or a hint, so it is not the first try any more. */
  slipped?: boolean | undefined;
  /** Told whether something has been tried already. */
  begun?: RefObject<boolean> | undefined;
  /** At the first wrong move or hint. */
  onSlip?: (() => void) | undefined;
  onResult?: (solved: boolean, ended: Ended) => void;
  onNext: () => void;
  onPrevious?: (() => void) | undefined;
}) {
  const { attempt, finish } = useGames();
  const known = useLibrary((s) => card.from === 'game' && s.games.some((g) => g.id === card.mistake.gameId));
  const recordPattern = useSettings((s) => s.recordPattern);
  const hardcore = useSettings((s) => s.settings.hardcore);
  /** It was not solved, or not as it has to be in hardcore, so it will be asked again. */
  const [stays, setStays] = useState(false);
  const [lead, setLead] = useState<Exercise['lead'] | null>(card.from === 'game' ? null : undefined);
  const [history, setHistory] = useState<string[]>([]);
  /** What was wrong with the move of the game. */
  const [wrong, setWrong] = useState<Said>([]);

  // The move before a mistake is often the whole point, so fetch it from the game.
  useEffect(() => {
    if (card.from !== 'game') return;
    let live = true;
    const { gameId, ply, kind, played } = card.mistake;
    api
      .game(gameId)
      .then((game) => {
        const line = importPgn(game.pgn).games[0]?.line;
        if (!live) return;
        setHistory(line?.plies.slice(0, ply).map((p) => p.san) ?? []);
        const review = game.review as Review | null;
        // The game may have been analysed again since, but it still has the same moves.
        if (kind === 'blunder' && line?.plies[ply]?.uci === played && review?.positions[ply + 1]) setWrong(whatWentWrong(line, review, ply));
        setLead(line && ply > 0 ? { fen: fenAt(line, ply - 1), uci: line.plies[ply - 1]!.uci } : undefined);
      })
      .catch(() => live && setLead(undefined));
    return () => {
      live = false;
    };
  }, [card]);

  const exercise = useMemo(
    () => (lead === null ? null : card.from === 'game' ? mistakeExercise(card.mistake, lead) : card.from === 'event' ? momentExercise(card.moment) : puzzleExercise(card.puzzle, card.pattern)),
    [card, lead],
  );
  /** Played once more, it counts as long as it is still to be practised. In hardcore a sitting has only one first try. */
  const standing = () => {
    const waiting = due(useLibrary.getState().mistakes).find((mistake) => keyOf({ from: 'game', mistake }) === keyOf(card));
    const open = card.from === 'pattern' ? !useSettings.getState().patterns[card.pattern]?.solved.includes(card.puzzle[0]) : !!waiting;
    return { waiting, counts: !before || (open && !(hardcore && before === 'now')) };
  };
  const state = useExercise(exercise, (outcome, _other, how) => {
    const solved = solves(outcome, hardcore);
    onResult?.(solved, how);
    const { waiting, counts } = standing();
    setStays(counts && !solved && card.from !== 'event');
    if (counts && card.from === 'pattern') recordPattern(card.pattern, card.puzzle[0], solved);
    Promise.all([finish(card, outcome), counts && card.from === 'game' && attempt((waiting ?? card.mistake).id, solved)]).catch((error: Error) => {
      // An exercise can be gone by now, when a longer look at the game has found something else.
      if (!(error instanceof ApiError && error.status === 404)) toast(`This result was not kept. ${wordsFor(error)}`, true);
    });
  }, { ended, slipped });

  const over = state?.status === 'solved' || state?.status === 'revealed';
  const missed = !!state && state.outcome !== 'clean' && !over;
  useEffect(() => {
    if (!missed) return;
    if (!slipped) onSlip?.();
    setStays(hardcore && standing().counts && card.from !== 'event');
    // It is told once, whoever listens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [missed]);
  const tried = !!state && (over || state.outcome !== 'clean' || state.line.plies.length > 0);
  useEffect(() => {
    if (begun) begun.current = tried;
  }, [begun, tried]);

  const start = positionOf(card);
  const side = turnOf(start);
  const pattern = patternOf(card);
  const moment = card.from === 'event' ? card.moment : null;
  const own = moment?.own;
  const context: CoachContext | null = exercise && {
    fen: exercise.fen,
    history,
    previous: exercise.lead,
    user: own ? opposite(side) : side,
    opening: null,
    played: card.from === 'game' ? card.mistake.played : null,
    best: { line: exercise.solution, score: null },
    note: pattern ? `This is a puzzle about this pattern: ${pattern.name}. ${pattern.idea}`
      : own ? 'This position is from one of the student’s own games. The move just before was the student’s mistake. The student is looking for the opponent’s best answer, to learn to see it coming.'
      : moment ? `This position is from a tournament game, ${moment.white} against ${moment.black}, ${moment.event}. The move just before was a mistake.`
      : 'This position is from one of the student’s own games.',
  };

  return (
    <ExerciseStage
      state={state}
      fen={start}
      side={side}
      title={title}
      back={back}
      place={place}
      task={card.from === 'game' ? <OwnTask mistake={card.mistake} /> : moment ? (own ? <AnswerTask moment={moment} /> : <EventTask moment={moment} />) : <p>{pattern!.task}</p>}
      by={moment && !own ? moverOf(moment) : undefined}
      context={context}
      onNext={onNext}
      after={<button className="button primary" onClick={onNext} autoFocus={!byFinger()}>{last ? 'Finish' : 'Next'} <ArrowRight aria-hidden /></button>}
      slip={wrong.length > 0 && card.from === 'game' ? sentences(['You played ', { fen: card.mistake.fen, uci: card.mistake.played, kind: 'played' }, '.'], wrong) : undefined}
      meanwhile={stays && <p className="hint">Hardcore: only the first try counts, without a hint. This one stays in the deck, but find it all the same.</p>}
      extra={
        <>
          {stays && <p className="hint">{state?.outcome === 'shown' ? 'You have seen the answer' : 'Only the first try counts, without a hint'}, so this one stays in the deck.</p>}
          {card.from === 'game' && known && (
            <Link className="text-link" to={`/review/${card.mistake.gameId}?ply=${card.mistake.ply + 1}`}>See it in the game</Link>
          )}
          {moment && own && (
            <div className="remember">
              <Lightbulb aria-hidden />
              <p>
                {own.better && <>Better was <MoveName move={{ fen: moment.lead.fen, uci: own.better, kind: 'best' }} />. </>}
                Before you move, ask: {own.ask}
              </p>
            </div>
          )}
          {moment && (own || !PHONE) && <Link className="text-link" to={moment.to}>See it in the game</Link>}
          {pattern && <p className="pattern-idea"><Sparkles aria-hidden /><span><strong>{pattern.name}.</strong> <Say said={pattern.idea} /></span></p>}
        </>
      }
      foot={
        <>
          <button className="button" onClick={onPrevious} disabled={!onPrevious}><ChevronLeft aria-hidden /> Previous</button>
          {!over && <button className="button" onClick={onNext}>{last ? 'Finish' : 'Skip'}</button>}
        </>
      }
    />
  );
}

const momentExercise = ({ fen, lead, line, mateIn = null }: EventMoment): Exercise => ({ id: fen, fen, lead, solution: line, rule: mateIn ? 'mate' : 'best', mateIn });

const moverOf = ({ fen, white, black }: EventMoment) => (turnOf(fen) === 'white' ? white : black);

function EventTask({ moment }: { moment: EventMoment }) {
  const { lead, fen, white, black, event } = moment;
  return (
    <>
      <p>
        {turnOf(fen) === 'white' ? black : white} just played <MoveName move={{ ...lead, kind: 'played' }} />, {inWords(lead.fen, lead.uci)}. That was a mistake. What did {moverOf(moment)} answer?
      </p>
      <small>{white} vs {black}, {event}, move {fen.split(' ')[5]}</small>
    </>
  );
}

/** The user's own mistake, from the other side of the board. */
function AnswerTask({ moment }: { moment: EventMoment }) {
  const { lead, event, mateIn } = moment;
  return (
    <>
      <p>
        You played <MoveName move={{ ...lead, kind: 'played' }} />, {inWords(lead.fen, lead.uci)}. That {mateIn ? `allows checkmate in ${mateIn}` : 'was a mistake'}.{' '}
        Now the board is turned round, and you are {moverOf(moment)}. {mateIn ? 'Find it.' : 'What is the best answer?'}
      </p>
      <small>Your game{event && `, ${dayWithin(event)}`}, move {lead.fen.split(' ')[5]}</small>
    </>
  );
}

function OwnTask({ mistake }: { mistake: Mistake }) {
  const played = <><MoveName move={{ fen: mistake.fen, uci: mistake.played, kind: 'played' }} />, {inWords(mistake.fen, mistake.played)}</>;
  const task =
    mistake.kind === 'missed-mate'
      ? <>You had checkmate in {mistake.mateIn} and played {played}. Find it{(mistake.mateIn ?? 1) > 1 && ', and play it to the end'}.</>
      : mistake.kind === 'blunder'
        ? <>You played {played}. It went wrong. What is better?</>
        : <>Your opponent just made a mistake, and you let it go: you played {played}. What punishes it?</>;
  return (
    <>
      <p>{task}</p>
      <small>
        {mistake.white} vs {mistake.black}
        {mistake.playedOn ? `, ${dayWithin(mistake.playedOn)}` : ''}, move {mistake.fen.split(' ')[5]}
      </small>
    </>
  );
}
