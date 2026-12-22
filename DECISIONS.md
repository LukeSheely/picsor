# Decisions

Each entry: what was decided, the alternative, and why. Entries marked *proposed* are waiting for approval.

## Step 0: Plan

### Block outside traffic with a local filtering proxy, not only Playwright's request interception (*proposed*)

- **Decision:** The screenshot browser sends all its traffic through a small proxy inside PicsOr. The proxy allows only the exact host and port I registered. When rendering SVG or HTML visuals, it allows nothing.
- **Alternative:** Use only Playwright's `page.route()` to approve or block each request.
- **Reason:** Playwright's network docs say the handler is called once for the original request, and the browser then follows redirects on its own. A registered page could redirect to an outside site without being checked again. The proxy sees every connection, including redirects.

### Support macOS, Windows and Linux, with a separate wall on each computer

- **Decision:** One codebase with a small per-system layer for folder locations and file permissions. Each computer runs its own PicsOr.
- **Alternative:** Sync the computers, or let one computer's PicsOr accept connections from the others.
- **Reason:** Syncing or listening on the network would break the rule that nothing leaves the computer and the server listens on `127.0.0.1` only.

### Unknown applies only to Working cards

- **Decision:** A Working card with no report for 30 minutes becomes Unknown. Other statuses stay as they are.
- **Alternative:** Apply the 30-minute rule to every card.
- **Reason:** Finished tasks stop reporting, so every Done card would become Unknown.

### Inbox images are labeled Made by AI until I say otherwise

- **Decision:** An Inbox image becomes Captured only after I click "I took this".
- **Alternative:** Label every Inbox image Captured.
- **Reason:** An AI can save a file to the Inbox, so the folder doesn't prove who made the image.

### One card per pi session

- **Decision:** A new prompt in the same session reopens its card. Stopping pi mid-task shows Needs me.
- **Alternative:** One card per prompt.
- **Reason:** It keeps the wall short and gives the before and after slider several pictures of the same work.

### A small demo-first plan that follows the terms

- **Decision:** Focus on pi, real screenshots, the Claude connector and a polished wall. Browser chats are captured only by pressing a button, if that part gets built.
- **Alternative:** Fully automatic browser capture.
- **Reason:** It needs broad access to websites and may conflict with the AI sites' rules on automated access.

## Step 1: Server and safety

### Turn untrusted visuals into PNGs behind four separate locks

- **Decision:** JavaScript is off, a content policy allows only embedded styles and images, every request is cancelled, and the browser's only route out is a proxy that hangs up. Only the PNG is kept. This also accepts the traffic-blocking proposal from step 0.
- **Alternative:** Clean the SVG or HTML with a sanitizer and show it in the dashboard.
- **Reason:** A sanitizer has to recognize every possible trick. A PNG can't run anything, and one broken lock doesn't open the others.

### Use the screenshot browser to re-encode images

- **Decision:** Inbox images are opened in the same locked browser and screenshotted at their own size.
- **Alternative:** Add an image library such as sharp.
- **Reason:** It avoids another dependency, and damaged or hostile files are opened inside Chromium's sandbox instead of the server.

### Keep settings and tokens out of "Delete everything"

- **Decision:** It removes the database, pictures and Inbox contents, but keeps the hide-titles settings and the tools' tokens.
- **Alternative:** Remove the whole data folder.
- **Reason:** Losing the settings would quietly start saving hidden titles again. Neither file contains task data.
