# PicsOr

"Pics or it didn't happen." PicsOr is a private page on your own computer that shows what your AI tools are doing, with a picture of what each one delivered.

**The main rule: no picture, not done.** A finished task without a picture shows as Needs picture.

[![Five pi agents finish their websites on the PicsOr wall, then each site is used](docs/demo.gif)](docs/demo.mp4)

**[Watch the full demo](docs/demo.mp4)** (1 min 44 s, with sound). Five real pi agents each turn a plain page into a working website. The captions say where the video is sped up. The preview above is trimmed and runs faster.

## What the agents built

Each site is plain HTML, CSS and JavaScript and works without the internet. The [data sources](demo/sites/DATA.md) are public.

| Site | What it does |
| --- | --- |
| [Earthquake globe](demo/sites/quake-globe/after) | A month of real earthquakes on a 3D globe you can spin and replay |
| [Mount Baker](demo/sites/mount-baker/after) | A 3D terrain model from real elevation data, with a movable sun |
| [Star map](demo/sites/star-map/after) | The real night sky for any date and latitude |
| [Warming record](demo/sites/warming-record/after) | Global temperature for every month since 1880, from NASA data |
| [Drum machine](demo/sites/drum-machine/after) | Eight voices and sixteen steps, with every sound made in the browser |

The [briefs](demo/sites.ts) they were given are in the repository too.

## Try it

You need Node 24.12 or newer, on a Mac or Linux.

```bash
git clone https://github.com/LukeSheely/picsor.git
cd picsor
./demo.sh
```

![The PicsOr wall with sample tasks](docs/wall.png)

The tasks on this wall are made up. The websites are the real ones above.

This installs what it needs the first time, then opens the wall in your browser. Press Enter for a new login link, or Ctrl+C to stop. `./demo.sh live` runs real pi agents.

On Windows, or to do it by hand:

```bash
npm install
npx playwright install chromium --only-shell
npm run demo
```

Then open the link it prints. It works once, for 60 seconds.

| Command | What it does |
| --- | --- |
| `npm run demo` | A wall of sample tasks. Uses no AI. Deleted when you stop it. |
| `npm run demo:live` | Runs five real pi agents at once building sample sites. **Uses your pi account.** Add `-- 2` to run only two. |
| `npm start` | Your real wall |
| `npm test` | All tests, including the thirteen safety tests |

## Connect your tools

Run `npm start` once first, so the private folder and tokens exist.

**pi (macOS and Linux):** link the extension, then restart pi or type `/reload`.

```bash
ln -s "$PWD/pi-extension" ~/.pi/agent/extensions/picsor
```

On Windows, copy the `pi-extension` folder to `%USERPROFILE%\.pi\agent\extensions\picsor`.

To get automatic screenshots, open Settings on the wall and enter a project folder and its `http://localhost` address. Start the project's server yourself: PicsOr never runs commands from your projects. Without a page, pi draws a summary instead.

**Claude desktop app:** add this to `claude_desktop_config.json` (Settings > Developer), using full paths, then restart Claude.

```json
{
  "mcpServers": {
    "picsor": {
      "command": "/full/path/to/node",
      "args": ["/full/path/to/picsor/connector/main.ts", "claude"]
    }
  }
}
```

**ChatGPT desktop app:** open Settings > MCP servers > Add server, choose STDIO, and use the same command with `chatgpt` as the last argument. According to OpenAI's docs, this is for Work and Codex tasks on "This computer", not cloud tasks. Codex CLI shares the setting, so its tasks also appear as ChatGPT.

Then paste the matching text from [AI-INSTRUCTIONS.md](AI-INSTRUCTIONS.md) into each app.

## How it works

```text
pi extension ──────┐                       ┌─> SQLite and PNG files (private folder)
Claude connector ──┼─> server on 127.0.0.1 ┤
ChatGPT connector ─┘    checks everything  └─> locked-down browser makes each picture
                               │
                               └─> dashboard (live updates)
```

| Folder | Contents |
| --- | --- |
| `server/` | Request check, storage, card status, pictures |
| `dashboard/` | The React page |
| `pi-extension/` | Reports pi's work |
| `connector/` | Three send-only tools for the desktop apps |
| `shared/` | The exact messages PicsOr accepts |
| `demo/` | Sample sites and tasks, and the video recorder |
| `tests/` | The thirteen safety tests and the rest |

[DECISIONS.md](DECISIONS.md) explains the main choices.

Each card's **Go to** line says where to find the AI: a desktop app, or a terminal in the project folder. Hover to see the full folder path. **Open page** opens the project's registered page.

## What is collected

Only the tool, title, status, time, task ID and picture. pi also sends the project folder.

**Never collected:** prompts, conversations, attachments, file contents, cookies, sign-ins or environment variables.

- Everything stays on this computer. There is no sync, sharing, analytics or outside request.
- Cards are deleted 14 days after their last update unless pinned.
- "Delete everything" removes the database, all pictures and the Inbox contents. It keeps your settings, including folder paths, and the tools' tokens.
- Ignored folders send nothing. Hidden titles are never saved.

| System | Private folder |
| --- | --- |
| macOS | `~/Library/Application Support/PicsOr` |
| Windows | `%LOCALAPPDATA%\PicsOr` |
| Linux | `~/.local/share/PicsOr` |

## What the labels mean

- **Captured:** PicsOr photographed the real page. It proves what the page looked like, not that everything works.
- **Made by AI:** the AI drew or chose it. It shows what the AI says it did, which is not proof.

## Known limits

- **Only macOS is tested.** The code is written for Windows and Linux too, but the tests haven't been run there.
- The connector is tested by automated tests, not yet inside the Claude or ChatGPT apps.
- Programs running under your own account, including pi, could open PicsOr's files directly. The tools can't show one AI another's tasks, but file permissions can't stop your own programs.
- An AI can forget to call the tools, or draw something misleading.
- A Claude or ChatGPT task that takes more than 30 minutes shows Unknown, because those apps can't send regular updates.
- Screenshots show the first screen of a page. Anything the page loads from the internet, such as web fonts, is blocked and missing. Pages that need a sign-in show their signed-out view.
- pi isn't tracked when it starts with `--no-extensions` or uses another config folder, such as inside WSL.
- If two pi sessions are open in the same folder, **Go to** can't tell which terminal is which. It also can't name the exact Claude or ChatGPT chat.
- Resuming an old pi session starts a new card. Subagents that run as separate pi programs get their own cards.
- The Claude and ChatGPT apps may keep their own logs of what they send to connectors.
- Deleted data may still exist in backups or on the disk until it is overwritten.
- Browser chats aren't tracked. Doing that automatically would need broad access to the chat sites and may conflict with their terms.

## How it was made

Built with an AI coding agent, from my requirements and safety rules. [DECISIONS.md](DECISIONS.md) records the options and why each was chosen.

To work on it, install [gitleaks](https://github.com/gitleaks/gitleaks) and turn on the check that blocks secrets before each commit:

```bash
git config core.hooksPath .githooks
```

## License

[MIT](LICENSE). The sample sites' data comes from other sources with their own terms, listed in [DATA.md](demo/sites/DATA.md).
