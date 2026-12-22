import { useState } from 'react';
import type { Picture } from '../../shared/types.ts';

/** Two pictures on top of each other. The slider decides how much of the newer one is covered. */
export function Compare({ before, after }: { before: Picture; after: Picture }) {
  const [split, setSplit] = useState(22);
  return (
    <div className="compare">
      <img src={`/api/pictures/${after.id}`} alt="After" />
      <img src={`/api/pictures/${before.id}`} alt="Before" style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }} />
      <div className="divider" style={{ left: `${split}%` }} />
      <input type="range" min="0" max="100" value={split} aria-label="Compare before and after" onChange={(event) => setSplit(Number(event.target.value))} />
      <span className="side" hidden={split < 14}>Before</span>
      <span className="side after" hidden={split > 82}>After</span>
    </div>
  );
}
