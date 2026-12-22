import { useRef, useState, type FormEvent } from 'react';
import type { Settings, Tool } from '../../shared/types.ts';
import { change } from './api.ts';
import { folderName, TOOL, type Act } from './App.tsx';

/** After a change, the server's live update refreshes the wall and these lists. */
export function SettingsPanel({ settings, act }: { settings: Settings; act: Act }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [sure, setSure] = useState(false);
  const show = () => { setSure(false); dialog.current?.showModal(); };
  return (
    <>
      <button className="settings-button" onClick={show}>Settings</button>
      <dialog ref={dialog} className="settings" aria-label="Settings">
        <section>
          <h2>Screenshots</h2>
          <p>When pi finishes in one of these folders, PicsOr photographs its page.</p>
          {Object.entries(settings.pages).map(([folder, address]) => (
            <div className="row" key={folder}>
              <span title={folder}>{folderName(folder)}<small>{address}</small></span>
              <button onClick={() => act('/api/settings/page', { folder, address: null })}>Remove</button>
            </div>
          ))}
          <AddForm fields={[['folder', 'Full folder path'], ['address', 'http://localhost:5173']]} path="/api/settings/page"
            error="Use a full folder path and an http://localhost address." />
        </section>
        <section>
          <h2>Ignored folders</h2>
          <p>pi sends nothing from these folders or anything inside them.</p>
          {settings.ignored.map((folder) => (
            <div className="row" key={folder}>
              <span title={folder}>{folderName(folder)}<small>{folder}</small></span>
              <button onClick={() => act('/api/settings/ignore', { folder, ignored: false })}>Remove</button>
            </div>
          ))}
          <AddForm fields={[['folder', 'Full folder path']]} extra={{ ignored: true }} path="/api/settings/ignore" error="Use a full folder path." />
        </section>
        <section>
          <h2>Hide titles</h2>
          <p>New titles from these tools aren’t saved.</p>
          {(Object.keys(TOOL) as Tool[]).map((tool) => (
            <label key={tool}>
              <input type="checkbox" checked={settings.hiddenTitles.includes(tool)} onChange={(event) => act('/api/settings/hide-titles', { tool, hidden: event.target.checked })} />
              {TOOL[tool]}
            </label>
          ))}
        </section>
        <section>
          <h2>Delete everything</h2>
          <p>Removes every card and picture, including pinned ones, and all files in the PicsOr Inbox folder. Settings stay.</p>
          {sure
            ? <button className="danger" onClick={async () => { await act('/api/delete-everything', {}); dialog.current?.close(); }}>Yes, delete everything</button>
            : <button className="danger" onClick={() => setSure(true)}>Delete everything</button>}
        </section>
        <button className="close" onClick={() => dialog.current?.close()}>Close</button>
      </dialog>
    </>
  );
}

function AddForm({ fields, extra, path, error }: { fields: [string, string][]; extra?: object; path: string; error: string }) {
  const [failed, setFailed] = useState(false);
  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const body = { ...Object.fromEntries(new FormData(form)), ...extra };
    try {
      await change(path, body);
      setFailed(false);
      form.reset();
    } catch {
      setFailed(true);
    }
  }
  return (
    <form onSubmit={add}>
      {fields.map(([name, hint]) => <input key={name} name={name} placeholder={hint} aria-label={hint} required />)}
      <button>Add</button>
      {failed && <p role="alert">{error}</p>}
    </form>
  );
}
