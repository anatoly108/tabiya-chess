// A new phone shows that it belongs to the user with a code that is only shown on this Mac.
import { randomInt } from 'node:crypto';

/** Without letters and digits that look like others. */
const SIGNS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const LENGTH = 8;
/** How long a code can be used, from when it was last shown. */
const GOOD_FOR = 60 * 60_000;
/** After so many wrong ones there is a new code. */
const TRIES = 30;

/** What was typed or scanned, as it is written in the code. */
export const plain = (code: string) => code.toUpperCase().replace(/[^A-Z0-9]/g, '');
/** The code in an address, such as "/?c=ABCD2345", without anything that could do harm in a page. */
export const codeIn = (url = '/') => plain(new URL(url, 'http://local').searchParams.get('c') ?? '').slice(0, 20);

export class Pairing {
  private code: string | null = null;
  private until = 0;
  private wrong = 0;

  /** The code to show, which stays the same for as long as somebody looks at it. */
  show(now = Date.now()): string {
    if (!this.open(now)) {
      this.code = Array.from({ length: LENGTH }, () => SIGNS[randomInt(SIGNS.length)]).join('');
      this.wrong = 0;
    }
    this.until = now + GOOD_FOR;
    return this.code!;
  }

  /** Whether a phone can be connected at the moment. */
  open(now = Date.now()): boolean {
    return this.code !== null && now < this.until && this.wrong < TRIES;
  }

  /** Whether it is the code that is being shown. */
  shows(code: string, now = Date.now()): boolean {
    return this.open(now) && plain(code) === this.code;
  }

  /** The same code works more than once: an answer can get lost, and Safari and the Home Screen are two phones. */
  accepts(code: string, now = Date.now()): boolean {
    if (!this.open(now)) return false;
    if (this.shows(code, now)) return true;
    this.wrong++;
    return false;
  }

  close() {
    this.code = null;
  }
}
