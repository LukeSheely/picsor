import type { Card, Picture } from '../../shared/types.ts';
import { folderName, LABEL, titleOf, TOOL } from './App.tsx';

/** Everything that became Done since midnight, oldest first, as a strip of pictures. */
export function Recap({ cards, onOpen }: { cards: Card[]; onOpen: (open: { card: Card; picture: Picture }) => void }) {
  const midnight = new Date().setHours(0, 0, 0, 0);
  const done = cards
    .filter((card) => card.status === 'done' && card.statusSince >= midnight)
    .sort((a, b) => a.statusSince - b.statusSince);
  return (
    <main className="recap">
      <h2>{new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</h2>
      {done.length === 0 && <p className="notice">Nothing finished yet today.</p>}
      <ol>
        {done.map((card) => {
          const picture = card.pictures[0]!;
          return (
            <li key={card.id}>
              <button className="picture" onClick={() => onOpen({ card, picture })} aria-label={`Enlarge picture for ${titleOf(card)}`}>
                <img src={`/api/pictures/${picture.id}`} alt="" />
              </button>
              <h3>{titleOf(card)}</h3>
              <p>
                <time>{new Date(card.statusSince).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</time>
                {TOOL[card.tool]}{card.folder && <> · {folderName(card.folder)}</>}
                <span className={`label ${picture.label}`}>{LABEL[picture.label]}</span>
              </p>
            </li>
          );
        })}
      </ol>
    </main>
  );
}
