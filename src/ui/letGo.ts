import type { MouseEvent } from 'react';

/** After a click the keyboard goes back to the board, instead of staying with the thing clicked. */
export const letGo = (event: MouseEvent<HTMLElement>) => {
  if (event.detail) event.currentTarget.blur();
};
