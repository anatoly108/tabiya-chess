import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync, type SQLOutputValue } from 'node:sqlite';
import type {
  DoneExercise,
  GameSummary,
  Mistake,
  NewGame,
  Outcome,
  ReviewUpdate,
  SavedGame,
  StoredGame,
  StudiedPlayer,
} from '../shared/types.ts';

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS games (
    id          TEXT PRIMARY KEY,
    fingerprint TEXT NOT NULL UNIQUE,
    source      TEXT NOT NULL,
    added_at    INTEGER NOT NULL,
    white       TEXT NOT NULL,
    black       TEXT NOT NULL,
    result      TEXT NOT NULL,
    played_on   TEXT,
    opening     TEXT,
    plies       INTEGER NOT NULL,
    side        TEXT,
    pgn         TEXT NOT NULL,
    review      TEXT,
    accuracy    TEXT,
    counts      TEXT
  );
  CREATE INDEX IF NOT EXISTS games_added ON games (added_at DESC);

  CREATE TABLE IF NOT EXISTS mistakes (
    id      TEXT PRIMARY KEY,
    game_id TEXT NOT NULL REFERENCES games (id) ON DELETE CASCADE,
    ply     INTEGER NOT NULL,
    kind    TEXT NOT NULL,
    fen     TEXT NOT NULL,
    played  TEXT NOT NULL,
    best    TEXT NOT NULL,
    line    TEXT NOT NULL,
    mate_in INTEGER,
    box     INTEGER NOT NULL DEFAULT 0,
    due_at  INTEGER NOT NULL DEFAULT 0,
    UNIQUE (game_id, ply)
  );

  CREATE TABLE IF NOT EXISTS memory (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS done (
    key     TEXT PRIMARY KEY,
    card    TEXT NOT NULL,
    times   INTEGER NOT NULL,
    at      INTEGER NOT NULL,
    outcome TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sessions (
    id       TEXT PRIMARY KEY,
    saved_at INTEGER NOT NULL,
    about    TEXT NOT NULL,
    session  TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS players (
    key        TEXT PRIMARY KEY,
    name       TEXT NOT NULL,
    studied_at INTEGER NOT NULL,
    study      TEXT NOT NULL
  );
`;

type Row = Record<string, SQLOutputValue>;
const json = <T>(value: SQLOutputValue | undefined): T | null =>
  typeof value === 'string' ? (JSON.parse(value) as T) : null;

/** The first characters of a header's text, or nothing when the header is missing. */
const header = (name: string, length: number) =>
  `CASE WHEN instr(pgn, '[${name} "') THEN substr(pgn, instr(pgn, '[${name} "') + ${name.length + 3}, ${length}) END`;
const rating = (name: string) => `CAST(${header(name, 5)} AS INTEGER)`;

const SUMMARY = `id, source, added_at, white, black, result, played_on, opening, plies, side,
  ${rating('WhiteElo')} AS white_rating, ${rating('BlackElo')} AS black_rating,
  ${header('TimeControl', 20)} AS control,
  review IS NOT NULL AS reviewed, strength, accuracy, counts`;

const summary = (row: Row): GameSummary => ({
  id: row['id'] as string,
  source: row['source'] as GameSummary['source'],
  addedAt: row['added_at'] as number,
  white: row['white'] as string,
  black: row['black'] as string,
  result: row['result'] as string,
  playedOn: row['played_on'] as string | null,
  opening: row['opening'] as string | null,
  plies: row['plies'] as number,
  side: row['side'] as GameSummary['side'],
  ratings: { white: (row['white_rating'] as number) || null, black: (row['black_rating'] as number) || null },
  control: (row['control'] as string | null)?.split('"')[0] || null,
  reviewed: Boolean(row['reviewed']),
  strength: row['strength'] as number,
  accuracy: json(row['accuracy']),
  counts: json(row['counts']),
});

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** Waits before a solved exercise returns, by Leitner box. */
const INTERVALS = [0, 4 * HOUR, DAY, 3 * DAY, 7 * DAY, 21 * DAY];

export class Database {
  private readonly db: DatabaseSync;

  constructor(path: string) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    this.db = new DatabaseSync(path);
    // No write-ahead log: everything is always in the one file, so copying it is a full backup.
    this.db.exec('PRAGMA busy_timeout = 3000; PRAGMA journal_mode = DELETE; PRAGMA foreign_keys = ON;');
    this.db.exec(SCHEMA);
    this.transaction(() => this.upgrade());
  }

  /** Brings a database from an earlier version of the app up to date, keeping everything in it. */
  private upgrade() {
    const { user_version: version } = this.db.prepare('PRAGMA user_version').get() as { user_version: number };
    if (version < 1) {
      this.db.exec('ALTER TABLE games ADD COLUMN strength INTEGER NOT NULL DEFAULT 0');
      // Exercises were not remembered once they were done, but the date they return on gives them away.
      const add = this.db.prepare('INSERT OR IGNORE INTO done (key, card, times, at, outcome) VALUES (?, ?, ?, ?, ?)');
      for (const mistake of this.listMistakes()) {
        const { kind, fen, box, dueAt } = mistake;
        if (dueAt > 0)
          add.run(`${kind}|${fen}`, JSON.stringify({ from: 'game', mistake }), Math.max(1, box), dueAt - INTERVALS[box]!, box ? 'clean' : 'helped');
      }
      this.db.exec('PRAGMA user_version = 1');
    }
  }

  private transaction<T>(job: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = job();
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  listGames(): GameSummary[] {
    return (this.db.prepare(`SELECT ${SUMMARY} FROM games ORDER BY added_at DESC, rowid DESC`).all() as Row[]).map(
      summary,
    );
  }

  getGame(id: string): StoredGame | null {
    const row = this.db.prepare(`SELECT ${SUMMARY}, pgn, review FROM games WHERE id = ?`).get(id) as
      | Row
      | undefined;
    if (!row) return null;
    return { ...summary(row), pgn: row['pgn'] as string, review: json(row['review']) };
  }

  /** Adds a game, or returns the one already stored with the same identity. */
  addGame(game: NewGame): { id: string; existed: boolean } {
    const fingerprint = createHash('sha256').update(game.identity).digest('hex');
    const known = this.db.prepare('SELECT id FROM games WHERE fingerprint = ?').get(fingerprint);
    if (known) return { id: known['id'] as string, existed: true };
    const id = randomUUID();
    this.db
      .prepare(
        `INSERT INTO games (id, fingerprint, source, added_at, white, black, result, played_on, opening, plies, side, pgn)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        fingerprint,
        game.source,
        Date.now(),
        game.white,
        game.black,
        game.result,
        game.playedOn,
        game.opening,
        game.plies,
        game.side,
        game.pgn,
      );
    return { id, existed: false };
  }

  /** Changing sides invalidates the counts and exercises, which belong to one side. */
  setSide(id: string, side: GameSummary['side']) {
    return this.db.prepare('UPDATE games SET side = ? WHERE id = ?').run(side, id).changes > 0;
  }

  saveReview(id: string, update: ReviewUpdate): boolean {
    return this.transaction(() => {
      const { changes } = this.db
        .prepare('UPDATE games SET review = ?, strength = ?, accuracy = ?, counts = ? WHERE id = ?')
        .run(
          JSON.stringify(update.review),
          update.strength,
          JSON.stringify(update.accuracy),
          JSON.stringify(update.counts),
          id,
        );
      if (!changes) return false;
      // Keep practice progress for moments that are still mistakes after a new review.
      const kept = new Set(update.mistakes.map((m) => m.ply));
      const old = this.db.prepare('SELECT ply FROM mistakes WHERE game_id = ?').all(id) as Row[];
      const remove = this.db.prepare('DELETE FROM mistakes WHERE game_id = ? AND ply = ?');
      for (const { ply } of old) if (!kept.has(ply as number)) remove.run(id, ply as number);
      const upsert = this.db.prepare(
        `INSERT INTO mistakes (id, game_id, ply, kind, fen, played, best, line, mate_in, box, due_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (game_id, ply) DO UPDATE SET
           kind = excluded.kind, fen = excluded.fen, played = excluded.played,
           best = excluded.best, line = excluded.line, mate_in = excluded.mate_in`,
      );
      // Games played on from one position share its mistakes, and so the progress on them.
      const twin = this.db.prepare('SELECT box, due_at FROM mistakes WHERE fen = ? AND kind = ?');
      for (const m of update.mistakes) {
        const known = twin.get(m.fen, m.kind);
        upsert.run(
          randomUUID(), id, m.ply, m.kind, m.fen, m.played, m.best, JSON.stringify(m.line), m.mateIn,
          known?.['box'] ?? 0, known?.['due_at'] ?? 0,
        );
      }
      return true;
    });
  }

  deleteGame(id: string): boolean {
    return this.db.prepare('DELETE FROM games WHERE id = ?').run(id).changes > 0;
  }

  /** Every position to practise, once, even when several stored games went through it. */
  listMistakes(): Mistake[] {
    const rows = this.db
      .prepare(
        `SELECT m.*, g.white, g.black, g.played_on FROM mistakes m JOIN games g ON g.id = m.game_id
         WHERE m.rowid IN (SELECT MIN(rowid) FROM mistakes GROUP BY fen, kind)
         ORDER BY m.due_at, g.added_at DESC, m.ply`,
      )
      .all() as Row[];
    return rows.map((row) => ({
      id: row['id'] as string,
      gameId: row['game_id'] as string,
      ply: row['ply'] as number,
      kind: row['kind'] as Mistake['kind'],
      fen: row['fen'] as string,
      played: row['played'] as string,
      best: row['best'] as string,
      line: json<string[]>(row['line']) ?? [],
      mateIn: row['mate_in'] as number | null,
      box: row['box'] as number,
      dueAt: row['due_at'] as number,
      white: row['white'] as string,
      black: row['black'] as string,
      playedOn: row['played_on'] as string | null,
    }));
  }

  /** A clean solve moves the exercise one box up; anything else sends it back to the start. */
  recordAttempt(id: string, solved: boolean): { box: number; dueAt: number } | null {
    const row = this.db.prepare('SELECT box, fen, kind FROM mistakes WHERE id = ?').get(id);
    if (!row) return null;
    const box = solved ? Math.min(INTERVALS.length - 1, (row['box'] as number) + 1) : 0;
    const dueAt = Date.now() + INTERVALS[box]!;
    this.db
      .prepare('UPDATE mistakes SET box = ?, due_at = ? WHERE fen = ? AND kind = ?')
      .run(box, dueAt, row['fen']!, row['kind']!);
    return { box, dueAt };
  }

  // ---- Finished exercises ------------------------------------------------------------------

  listDone(): DoneExercise[] {
    const rows = this.db.prepare('SELECT * FROM done ORDER BY at DESC').all() as Row[];
    return rows.map((row) => ({
      key: row['key'] as string,
      card: json(row['card']),
      times: row['times'] as number,
      at: row['at'] as number,
      outcome: row['outcome'] as Outcome,
    }));
  }

  recordDone(key: string, card: unknown, outcome: Outcome): DoneExercise {
    const at = Date.now();
    const row = this.db
      .prepare(
        `INSERT INTO done (key, card, times, at, outcome) VALUES (?, ?, 1, ?, ?)
         ON CONFLICT (key) DO UPDATE SET
           card = excluded.card, times = times + 1, at = excluded.at, outcome = excluded.outcome
         RETURNING times`,
      )
      .get(key, JSON.stringify(card), at, outcome) as Row;
    return { key, card, times: row['times'] as number, at, outcome };
  }

  // ---- Games on the board ------------------------------------------------------------------

  listSessions(): SavedGame[] {
    const rows = this.db.prepare('SELECT id, saved_at, about FROM sessions ORDER BY saved_at DESC').all() as Row[];
    return rows.map((row) => ({
      id: row['id'] as string,
      savedAt: row['saved_at'] as number,
      about: json<SavedGame['about']>(row['about'])!,
    }));
  }

  getSession(id: string): { savedAt: number; session: unknown } | null {
    const row = this.db.prepare('SELECT saved_at, session FROM sessions WHERE id = ?').get(id) as Row | undefined;
    return row ? { savedAt: row['saved_at'] as number, session: json(row['session']) } : null;
  }

  saveSession(id: string, about: SavedGame['about'], session: unknown): number {
    const at = Date.now();
    this.db
      .prepare(
        `INSERT INTO sessions (id, saved_at, about, session) VALUES (?, ?, ?, ?)
         ON CONFLICT (id) DO UPDATE SET saved_at = excluded.saved_at, about = excluded.about, session = excluded.session`,
      )
      .run(id, at, JSON.stringify(about), JSON.stringify(session));
    return at;
  }

  deleteSession(id: string): boolean {
    return this.db.prepare('DELETE FROM sessions WHERE id = ?').run(id).changes > 0;
  }

  // ---- Players studied for a rematch --------------------------------------------------------

  listPlayers(): StudiedPlayer[] {
    const rows = this.db.prepare('SELECT name, studied_at, study FROM players ORDER BY studied_at DESC').all() as Row[];
    return rows.map((row) => ({ name: row['name'] as string, studiedAt: row['studied_at'] as number, study: json(row['study']) }));
  }

  savePlayer(name: string, study: unknown): StudiedPlayer {
    const studiedAt = Date.now();
    this.db
      .prepare(
        `INSERT INTO players (key, name, studied_at, study) VALUES (?, ?, ?, ?)
         ON CONFLICT (key) DO UPDATE SET name = excluded.name, studied_at = excluded.studied_at, study = excluded.study`,
      )
      .run(name.toLowerCase(), name, studiedAt, JSON.stringify(study));
    return { name, studiedAt, study };
  }

  readMemory(): Record<string, unknown> {
    const rows = this.db.prepare('SELECT key, value FROM memory').all() as Row[];
    return Object.fromEntries(rows.map((r) => [r['key'] as string, json(r['value'])]));
  }

  writeMemory(key: string, value: unknown) {
    this.db
      .prepare('INSERT INTO memory (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value')
      .run(key, JSON.stringify(value));
  }

  close() {
    this.db.close();
  }
}
