import { create } from 'zustand';
import type { CoachErrorCode, CoachMessage, CoachModel, CoachStatus } from '../../shared/types.ts';
import { recite } from '../demo/coach.ts';
import { DEMO } from '../demo/here.ts';
import { ApiError, CoachFailure, api, askCoach } from '../state/api.ts';

export type Turn = { question: string; answer: string };

/** What a conversation is about. */
export type Topic = {
  /** How to answer. */
  instructions: string;
  /** What the facts say something about, such as "the position". */
  about: string;
  /** Works out what the model has to know. */
  facts: (signal: AbortSignal) => Promise<string>;
};

export type Thread = {
  turns: Turn[];
  /** The question being answered right now. */
  pending: { question: string; text: string; stage: 'engine' | 'thinking' | 'writing' } | null;
  error: CoachErrorCode | null;
  /** The question that got no answer, kept so it can be asked again. */
  failed: string | null;
};

type Models = { list: CoachModel[]; model: string; effort: string };

type CoachStore = {
  status: CoachStatus | null;
  models: Models | null;
  modelsError: string | null;
  threads: Record<string, Thread>;
  refresh: () => Promise<void>;
  loadModels: () => Promise<void>;
  choose: (model: string, effort: string) => Promise<void>;
  signIn: (returnTo: string, switchAccount?: boolean) => Promise<void>;
  disconnect: () => Promise<boolean>;
  ask: (key: string, topic: Topic, question: string) => Promise<void>;
  stop: (key: string) => void;
  /** Ends a conversation, so that the next question starts a new one. */
  forget: (key: string) => void;
};

export const EMPTY_THREAD: Thread = { turns: [], pending: null, error: null, failed: null };
const STORAGE = 'tabiya-answers';
const KEEP = 80;
/** How much of a long conversation goes along with the next question. */
const LATEST = 12;

const aborts = new Map<string, AbortController>();

function savedThreads(): Record<string, Thread> {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE) ?? '{}') as Record<string, Turn[]>;
    return Object.fromEntries(Object.entries(saved).map(([key, turns]) => [key, { ...EMPTY_THREAD, turns }]));
  } catch {
    return {};
  }
}

function saveThreads(threads: Record<string, Thread>) {
  const entries = Object.entries(threads).filter(([, t]) => t.turns.length).slice(-KEEP);
  try {
    localStorage.setItem(STORAGE, JSON.stringify(Object.fromEntries(entries.map(([k, t]) => [k, t.turns]))));
  } catch {
    // Answers can always be asked for again.
  }
}

export const useCoach = create<CoachStore>((set, get) => {
  const patch = (key: string, change: Partial<Thread>) =>
    set((s) => ({ threads: { ...s.threads, [key]: { ...(s.threads[key] ?? EMPTY_THREAD), ...change } } }));

  return {
    status: null,
    models: null,
    modelsError: null,
    threads: savedThreads(),

    async refresh() {
      const status = await api.coach();
      set({ status, ...(status.state === 'connected' ? {} : { models: null }) });
      if (status.state === 'connected' && !get().models) await get().loadModels();
    },

    async loadModels() {
      try {
        const { models, model, effort } = await api.coachModels();
        set({ models: { list: models, model, effort }, modelsError: null });
      } catch (error) {
        set({ modelsError: error instanceof ApiError ? error.message : 'unavailable' });
      }
    },

    async choose(model, effort) {
      const { models } = get();
      if (!models) return;
      set({ models: { ...models, model, effort } });
      try {
        await api.chooseModel(model, effort);
      } catch {
        set({ models });
        await get().loadModels();
      }
    },

    async signIn(returnTo, switchAccount) {
      const { url } = await api.signIn(returnTo, switchAccount);
      location.assign(url);
    },

    async disconnect() {
      const { revoked } = await api.disconnect();
      set({ models: null });
      await get().refresh();
      return revoked;
    },

    async ask(key, topic, question) {
      if (get().threads[key]?.pending) return;
      const abort = new AbortController();
      aborts.set(key, abort);
      const pending = { question, text: '', stage: 'engine' as const };
      patch(key, { pending, error: null, failed: null });
      const turns = get().threads[key]?.turns ?? [];
      let latest = '';
      const write = (text: string) => {
        latest = text;
        patch(key, { pending: { ...pending, text, stage: 'writing' } });
      };
      const answerFrom = async (): Promise<string> => {
        const facts = await topic.facts(abort.signal);
        patch(key, { pending: { ...pending, stage: 'thinking' } });
        // The facts lead the conversation once; later questions build on them.
        const messages: CoachMessage[] = [
          ...turns.slice(-LATEST).flatMap((turn): CoachMessage[] => [
            { role: 'user', text: turn.question },
            { role: 'assistant', text: turn.answer },
          ]),
          { role: 'user', text: question },
        ];
        messages[0] = { role: 'user', text: `Facts about ${topic.about}:\n${facts}\n\nMy question: ${messages[0]!.text}` };
        return askCoach({ instructions: topic.instructions, messages }, write, abort.signal);
      };
      try {
        const answer = await (DEMO ? recite(key, question, write, abort.signal) : answerFrom());
        patch(key, { turns: [...turns, { question, answer }], pending: null });
        saveThreads(get().threads);
      } catch (error) {
        if (abort.signal.aborted) {
          // Stopped by the user: what was written so far is still worth reading.
          patch(key, { pending: null, ...(latest ? { turns: [...turns, { question, answer: `${latest.trimEnd()} …` }] } : {}) });
          return saveThreads(get().threads);
        }
        const code = error instanceof CoachFailure ? error.code : 'unavailable';
        patch(key, { pending: null, error: code, failed: question });
        if (code === 'connect' || code === 'consent') void get().refresh();
      } finally {
        aborts.delete(key);
      }
    },

    stop: (key) => aborts.get(key)?.abort(),

    forget(key) {
      const { [key]: _, ...threads } = get().threads;
      set({ threads });
      saveThreads(threads);
    },
  };
});
