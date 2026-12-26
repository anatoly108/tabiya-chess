import { KNOWN } from '../state/recall.ts';

/** How many times in a row a line was played from memory without a mistake. */
export function CleanRuns({ clean }: { clean: number }) {
  return (
    <span className="pips" title={clean >= KNOWN ? 'You know this one' : `${clean} of ${KNOWN} clean runs from memory`}>
      {Array.from({ length: KNOWN }, (_, i) => <i key={i} className={i < clean ? 'on' : ''} />)}
    </span>
  );
}
