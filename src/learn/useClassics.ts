import { useEffect, useState } from 'react';
import type { Classic } from '../data/classics.ts';
import { loadClassics } from './classics.ts';

/** The famous games, or null until they are here. */
export function useClassics(): Classic[] | null {
  const [classics, setClassics] = useState<Classic[] | null>(null);
  useEffect(() => {
    let live = true;
    void loadClassics().then((list) => live && setClassics(list));
    return () => {
      live = false;
    };
  }, []);
  return classics;
}
