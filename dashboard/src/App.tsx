import { useCallback, useEffect, useRef, useState } from 'react';
import type { Card, Picture, Status, Tool, Wall } from '../../shared/types.ts';
import { change, getWall, SignedOut } from './api.ts';

const STATUS: Record<Status, string> = {
  working: 'Working',
  needs_me: 'Needs me',
  needs_picture: 'Needs picture',
  done: 'Done',
  unknown: 'Unknown',
};
const TOOL: Record<Tool, string> = { pi: 'pi', claude: 'Claude', chatgpt: 'ChatGPT' };
const LABEL = { captured: 'Captured', made_by_ai: 'Made by AI' };
const LABEL_HELP = {
  captured: 'A picture of the real result',
  made_by_ai: 'The AI made or chose this. It shows what the AI says it did, which is not proof.',
};

function ago(since: number, now: number): string {
  const minutes = Math.max(0, Math.floor((now - since) / 60_000));
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours} hr` : `${Math.floor(hours / 24)} d`;
}

const folderName = (path: string) => path.split(/[/\\]/).filter(Boolean).at(-1) ?? path;
const titleOf = (card: Card) => card.title ?? 'Title hidden';

export function App() {
  const [wall, setWall] = useState<Wall>();
  const [problem, setProblem] = useState<'signed-out' | 'offline'>();
  const [filter, setFilter] = useState<Status>();
  const [open, setOpen] = useState<{ card: Card; picture: Picture }>();

  const refresh = useCallback(async () => {
    try {
      setWall(await getWall());
      setProblem(undefined);
    } catch (error) {
      // Don't leave an old wall on screen looking current.
      setProblem(error instanceof SignedOut ? 'signed-out' : 'offline');
    }
  }, []);

  useEffect(() => {
    void refresh();
    const events = new EventSource('/api/events');
    events.onmessage = events.onopen = events.onerror = () => void refresh();
    const timer = setInterval(refresh, 30_000); // keeps times and Unknown current
    return () => { events.close(); clearInterval(timer); };
  }, [refresh]);

  const act = async (path: string, body: unknown) => {
    await change(path, body).catch(() => {});
    await refresh();
  };

  if (problem === 'signed-out') {
    return <p className="notice">Signed out. Press Enter in the terminal running PicsOr and open the new link.</p>;
  }
  if (problem === 'offline') return <p className="notice">PicsOr isn’t running. Start it from the terminal.</p>;
  if (!wall) return null;

  const cards = filter ? wall.cards.filter((card) => card.status === filter) : wall.cards;
  const count = (status: Status) => wall.cards.filter((card) => card.status === status).length;

  return (
    <>
      <header>
        <h1>PicsOr</h1>
        <nav aria-label="Filter by status">
          <button aria-pressed={!filter} onClick={() => setFilter(undefined)}>All {wall.cards.length}</button>
          {(Object.keys(STATUS) as Status[]).map((status) => count(status) > 0 || filter === status ? (
            <button key={status} aria-pressed={filter === status} onClick={() => setFilter(status)}>
              <i className={`dot ${status}`} />{STATUS[status]} {count(status)}
            </button>
          ) : null)}
        </nav>
        {wall.demo && <span className="sample">Sample data</span>}
        <Settings wall={wall} act={act} />
      </header>
      <main>
        {cards.length === 0 && <p className="notice">{filter ? `No ${STATUS[filter]} tasks.` : 'No tasks yet.'}</p>}
        {cards.map((card) => (
          <TaskCard key={card.id} card={card} now={wall.now} act={act} onOpen={(picture) => setOpen({ card, picture })} />
        ))}
      </main>
      {open && <Viewer title={titleOf(open.card)} picture={open.picture} onClose={() => setOpen(undefined)} />}
    </>
  );
}

type Act = (path: string, body: unknown) => Promise<void>;

function TaskCard({ card, now, act, onOpen }: { card: Card; now: number; act: Act; onOpen: (picture: Picture) => void }) {
  const picture = card.pictures[0];
  return (
    <article className={card.status}>
      <div className="frame">
        {picture ? (
          <button className="picture" onClick={() => onOpen(picture)} aria-label={`Enlarge picture for ${titleOf(card)}`}>
            <img src={`/api/pictures/${picture.id}`} alt="" />
          </button>
        ) : <span className="empty">No picture</span>}
      </div>
      <div className="details">
        {/* React inserts titles and folder names as plain text, never as HTML. */}
        <h2 title={card.title ?? undefined}>{titleOf(card)}</h2>
        <div className="line">
          <p className="source">{TOOL[card.tool]}{card.folder && <> · {folderName(card.folder)}</>}</p>
          {picture && <span className={`label ${picture.label}`} title={LABEL_HELP[picture.label]}>{LABEL[picture.label]}</span>}
        </div>
        <p className="status"><i className={`dot ${card.status}`} />{STATUS[card.status]}<span>{ago(card.statusSince, now)}</span></p>
        <div className="actions">
          <button aria-pressed={card.pinned} title="Pinned cards aren’t deleted after 14 days" onClick={() => act('/api/cards/pin', { cardId: card.id, pinned: !card.pinned })}>
            {card.pinned ? 'Unpin' : 'Pin'}
          </button>
          {picture && <button onClick={() => act('/api/pictures/delete', { pictureId: picture.id })}>Delete picture</button>}
          <button onClick={() => act('/api/cards/delete', { cardId: card.id })}>Delete card</button>
        </div>
      </div>
    </article>
  );
}

function Viewer({ title, picture, onClose }: { title: string; picture: Picture; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => dialog.current?.showModal(), []);
  return (
    <dialog ref={dialog} className="viewer" onClose={onClose} onClick={() => dialog.current?.close()} aria-label={title}>
      <img src={`/api/pictures/${picture.id}`} alt={title} />
      <p>{title}<span>{LABEL[picture.label]}</span><button>Close</button></p>
    </dialog>
  );
}

function Settings({ wall, act }: { wall: Wall; act: Act }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [sure, setSure] = useState(false);
  const show = () => { setSure(false); dialog.current?.showModal(); };
  return (
    <>
      <button className="settings-button" onClick={show}>Settings</button>
      <dialog ref={dialog} className="settings" aria-label="Settings">
        <h2>Hide titles</h2>
        <p>New titles from these tools aren’t saved.</p>
        {(Object.keys(TOOL) as Tool[]).map((tool) => (
          <label key={tool}>
            <input type="checkbox" checked={wall.hiddenTitles.includes(tool)} onChange={(event) => act('/api/settings/hide-titles', { tool, hidden: event.target.checked })} />
            {TOOL[tool]}
          </label>
        ))}
        <h2>Delete everything</h2>
        <p>Removes every card and picture, including pinned ones, and all files in the PicsOr Inbox folder.</p>
        <div className="row">
          {sure
            ? <button className="danger" onClick={async () => { await act('/api/delete-everything', {}); dialog.current?.close(); }}>Yes, delete everything</button>
            : <button className="danger" onClick={() => setSure(true)}>Delete everything</button>}
          <button onClick={() => dialog.current?.close()}>Close</button>
        </div>
      </dialog>
    </>
  );
}
