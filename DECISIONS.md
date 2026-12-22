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

## Step 2: pi

### Let the extension check the ignore list itself

- **Decision:** The extension reads the ignore list from PicsOr's private folder before each task. If the list can't be read, it sends nothing.
- **Alternative:** Send the folder and let the server drop it.
- **Reason:** "Ignored folders send nothing" is only true if nothing leaves pi.

### Ask pi for a missing picture once

- **Decision:** If pi used tools and finished without a picture, the extension asks once. It doesn't ask when PicsOr is off or a page is registered.
- **Alternative:** Leave the card at Needs picture, or keep asking.
- **Reason:** One reminder makes the main rule mostly automatic at a small cost. Repeating it could waste AI usage or loop forever.

### Pictures belong to a run

- **Decision:** Each new prompt after a finish starts a new run. Only an "after" picture from the current run counts toward Done.
- **Alternative:** Count any picture on the card.
- **Reason:** Otherwise an old picture, or the one taken before work began, would make unfinished work look Done.

### Two locks on WebRTC

- **Decision:** The screenshot browser is told not to send WebRTC traffic outside the proxy, and the feature is removed from pages.
- **Alternative:** Trust the proxy alone.
- **Reason:** A test showed WebRTC packets going around the proxy. The first setting I tried was ignored by the browser.

## Step 3: Connector

### Give the same reply every time

- **Decision:** `needs_me` and `finish_task` answer "Received." whether or not the task exists or its picture worked.
- **Alternative:** Return detailed errors.
- **Reason:** Detailed errors would let one AI find out about another's tasks. The cost is that an AI isn't told when its picture failed, so the card shows Needs picture.

## Step 4: Demo

### Save real agent results for the offline demo

- **Decision:** `npm run demo:live` runs real pi agents on made-up sites. `npm run demo` replays the pages they made, marked as sample data.
- **Alternative:** Draw fake results by hand, or require AI for every demo.
- **Reason:** The demo costs nothing to repeat, and the pictures still show what the agents really built.

### Give demo agents a preview tool, not a shell

- **Decision:** Demo agents can edit files and see screenshots of their own page after clicks, drags and key presses. They can't run commands.
- **Alternative:** Let them work without seeing the result, or give them full shell access.
- **Reason:** Seeing the page lets them fix their own design problems. The preview opens only one local address, so they don't need wider access.
