import { Check, X } from 'lucide-react';
import { useEffect, useId, useReducer, useRef, type ReactNode } from 'react';
import { create } from 'zustand';
import { addressOf } from '../base.ts';
import { navigate } from '../state/router.ts';
import { letGo } from './letGo.ts';
import { TOUCH, byFinger, showInPanel } from './touch.ts';

/** The keys that paste, as they are called on this computer. */
export const PASTE = /Mac|iP/.test(navigator.platform) ? 'Cmd+V' : 'Ctrl+V';

export function Link({
  to,
  className,
  title,
  current,
  onPointing,
  children,
}: {
  to: string;
  className?: string;
  title?: string;
  current?: boolean;
  /** Told whether the mouse or the keyboard focus is on it. */
  onPointing?: (on: boolean) => void;
  children: ReactNode;
}) {
  return (
    <a
      href={addressOf(to)}
      className={className}
      title={title}
      aria-current={current ? 'page' : undefined}
      {...(onPointing && {
        onPointerEnter: (event) => event.pointerType !== 'touch' && onPointing(true),
        onPointerLeave: () => onPointing(false),
        onFocus: (event) => event.currentTarget.matches(':focus-visible') && onPointing(true),
        onBlur: () => onPointing(false),
      })}
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey) return;
        event.preventDefault();
        navigate(to);
      }}
    >
      {children}
    </a>
  );
}

export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: T; label: ReactNode }[];
  value: T;
  onChange: (value: T) => void;
}) {
  const name = useId();
  const bar = useRef<HTMLDivElement>(null);
  /** What is above may be longer for another choice. The bar stays where it was tapped, and does not run away downwards. */
  const choose = (next: T) => {
    const top = () => bar.current?.getBoundingClientRect().top ?? 0;
    const before = top();
    onChange(next);
    requestAnimationFrame(() => top() > before && scrollBy(0, top() - before));
  };
  /** On a phone on its side what was asked for may be below the edge, also when it was there already. */
  const show = () => requestAnimationFrame(() => byFinger() && bar.current?.parentElement?.matches('.panel') && showInPanel(bar.current, true));
  return (
    <div className="segmented" role="radiogroup" aria-label={label} ref={bar}>
      {options.map((option) => (
        <label key={option.value} className={option.value === value ? 'on' : ''}>
          <input
            type="radio"
            name={name}
            checked={option.value === value}
            onChange={() => choose(option.value)}
            onClick={(event) => { letGo(event); show(); }}
          />
          {option.label}
        </label>
      ))}
    </div>
  );
}

export function Switch({
  checked,
  onChange,
  children,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  children: ReactNode;
}) {
  return (
    <label className="switch">
      <span>{children}</span>
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <i aria-hidden />
    </label>
  );
}

export function Dialog({
  title,
  children,
  onClose,
  open = false,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  /** There is a lot to choose from, and nothing is marked as the usual answer. */
  open?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useId();
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    // The browser marks the first button, which only a keyboard has a use for.
    if (open || TOUCH) dialog.focus();
    return () => dialog.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      className="dialog"
      tabIndex={-1}
      aria-labelledby={heading}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => event.target === ref.current && onClose()}
    >
      <div>
        <h2 id={heading}>{title}</h2>
        {children}
      </div>
    </dialog>
  );
}

type Question = { title: string; text: string; yes: string; no: string };
const useQuestion = create<{ question: Question | null; answer: (yes: boolean) => void }>(() => ({
  question: null,
  answer: () => undefined,
}));

/** Asks before something that cannot be undone. */
export const ask = (question: Question): Promise<boolean> =>
  new Promise((resolve) => {
    useQuestion.getState().answer(false);
    useQuestion.setState({
      question,
      answer: (yes) => {
        useQuestion.setState({ question: null, answer: () => undefined });
        resolve(yes);
      },
    });
  });

export function Questions() {
  const { question, answer } = useQuestion();
  if (!question) return null;
  return (
    <Dialog title={question.title} onClose={() => answer(false)}>
      <p>{question.text}</p>
      <div className="row end">
        <button className="button" autoFocus onClick={() => answer(false)}>{question.no}</button>
        <button className="button danger" onClick={() => answer(true)}>{question.yes}</button>
      </div>
    </Dialog>
  );
}

type Toast = { id: number; text: string; /** Null when it is neither good news nor bad. */ bad: boolean | null };
const useToasts = create<{ toasts: Toast[] }>(() => ({ toasts: [] }));
let nextToast = 1;

export function toast(text: string, bad: boolean | null = false) {
  const id = nextToast++;
  // The same words twice say nothing new.
  useToasts.setState((s) => ({ toasts: [...s.toasts.filter((t) => t.text !== text).slice(-2), { id, text, bad }] }));
  setTimeout(() => useToasts.setState((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), bad ? 7000 : 3200);
}

export function Toasts() {
  const { toasts } = useToasts();
  return (
    <div className="toasts" role="status">
      {toasts.map((t) => (
        <p key={t.id} className={t.bad ? 'bad' : ''}>
          {t.bad ? <X aria-hidden /> : t.bad === false && <Check aria-hidden />}
          {t.text}
        </p>
      ))}
    </div>
  );
}

export async function copyText(text: string, done: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast(done);
  } catch {
    toast('The browser did not allow copying. Use the download button instead.', true);
  }
}

export function saveFile(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/x-chess-pgn' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const pgnFileName = (white: string, black: string, date: string | null) =>
  `${[white, 'vs', black, date].filter(Boolean).join(' ').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '')}.pgn`;

/** "Today", "Yesterday", or the date. */
export function dayName(time: number): string {
  const day = new Date(time);
  const now = new Date();
  const ago = Math.round((new Date(now).setHours(0, 0, 0, 0) - new Date(time).setHours(0, 0, 0, 0)) / 86_400_000);
  if (ago <= 0) return 'Today';
  if (ago === 1) return 'Yesterday';
  return day.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', ...(day.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) });
}

/** The same for the date of a game, which may be known only roughly or not at all. */
export const dayOf = (day: string | null) => (day?.length === 10 ? dayName(new Date(`${day}T12:00:00`).getTime()) : (day ?? ''));

/** The same in the middle of a sentence: "today". */
export const dayWithin = (day: string | null) => dayOf(day).replace(/^[TY]/, (letter) => letter.toLowerCase());

/** Draws a page again every minute, and when the user comes back to it, for whatever depends on the time or the day. */
export function useClock() {
  const [, draw] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    const look = () => document.visibilityState === 'visible' && draw();
    const timer = setInterval(look, 60_000);
    document.addEventListener('visibilitychange', look);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', look);
    };
  }, []);
}

/** Runs a key handler unless the user is typing. */
export function useKeys(handler: (event: KeyboardEvent) => void) {
  const latest = useRef(handler);
  useEffect(() => {
    latest.current = handler;
  });
  useEffect(() => {
    const listen = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      if (target.closest('input:not([type=radio]):not([type=checkbox]), textarea, select, dialog')) return;
      // Arrow keys belong to a group of choices while it has the focus.
      if (event.key.startsWith('Arrow') && target.matches('input[type=radio], [role=tab]')) return;
      latest.current(event);
    };
    addEventListener('keydown', listen);
    return () => removeEventListener('keydown', listen);
  }, []);
}
