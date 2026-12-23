# Demo

| File | What it does |
| --- | --- |
| `sites/` | Five websites, each with its plain `before` page and the `after` version a pi agent built |
| `sites.ts` | The brief each agent was given |
| `samples.ts` | The made-up tasks for the sample wall |
| `live.ts` | Runs real pi agents on temporary copies of the sites |
| `preview.ts` | Lets those agents see and use their own page |
| `record.ts` | Records the demo video |

## Recording a video

**To record automatically:** `node demo/record.ts` runs five real pi agents and saves a captioned video in `recordings/`. It needs ffmpeg and uses your pi account. Add `--rehearse` to test it without AI. The `recordings/` folder isn't added to git.

To record it yourself, allow about 90 seconds. Record only the browser window. The link in the terminal is a one-time login.

**Option A, free:** `./demo.sh`. **Option B, live:** `./demo.sh live`, which uses your pi account. For a recording, start live and speed up the wait.

1. **The wall.** "AI tools say they're done all the time. PicsOr's rule is no picture, not done."
2. **Working cards (live).** "Five pi agents are each building a website. PicsOr already took the before pictures."
3. **A card turns Done.** "That's a real screenshot of the running page, so it's labeled Captured."
4. **Drag a slider** on Mount Baker or the earthquake globe, then press **Open page** and use the site.
5. **Run tests on every push (sample demo).** "A GitHub workflow has no page to photograph, so the AI drew a summary of the run. It's what the AI says it did, so it's labeled differently."
6. **Needs picture and Unknown (sample demo).** "It never guesses."
7. **Finished today.** Scroll the strip.
8. **Settings.** "Everything stays on my computer. I can ignore folders, hide titles or delete everything."

Say that pi agents built the sites from your briefs, using public data. In the sample demo, also say that the tasks and times are made up. `demo/sites/DATA.md` lists the data sources.
