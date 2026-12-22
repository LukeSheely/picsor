import { join } from 'node:path';

export const SITES_FOLDER = join(import.meta.dirname, 'sites');

const RULES = `Rules:
- Edit only index.html. Keep it one file: inline CSS, inline SVG for any artwork, no scripts, no outside files, fonts or links.
- Keep every fact already on the page exactly as it is, and don't add new facts, slogans or reviews.
- It is judged by a screenshot of the first 1200 by 750 pixels, so the most useful content must fit there and nothing important may be cut off. Make it work on a phone too.
- Make deliberate choices that suit this subject. Avoid the usual template look: no centered hero with a gradient, no emoji, no row of identical rounded cards with icons, no small uppercase label above every heading.
- Check your contrast and alignment by reading the code again, fix what is wrong, then stop.`;

/** Five made-up sites. Each prompt asks for a real redesign of a plain page. */
export const SITES = [
  {
    name: 'ember-coffee', title: 'Redesign the coffee shop page',
    prompt: `Redesign index.html, the shop page of a small coffee roaster. Make the four coffees the stars, each with its own drawn coffee bag whose color and simple pattern reflect how it tastes. Warm, confident and print-like, using a serif for names. Name, tasting notes, roast and price must be easy to compare.\n\n${RULES}`,
  },
  {
    name: 'night-sky', title: 'Turn the sky table into a chart',
    prompt: `Redesign index.html, a stargazing planner. Replace the table with a wide timeline of tonight, from about 16:00 to 09:00, showing when each object is up as an arc or bar with its highest point marked, over a background that moves from dusk to full dark to dawn. Mark sunset, full darkness and moonrise. Keep all the times and magnitudes readable as text.\n\n${RULES}`,
  },
  {
    name: 'trail-notes', title: 'Draw the trail profile',
    prompt: `Redesign index.html, a hiking guide page for one trail. Lead with a large, accurate elevation profile drawn as SVG from the distances and heights in the table, with each place labeled at the right point and layered hills behind it. Put the key numbers and the safety note close by. Feel like a well-made paper trail map: earthy inks on paper.\n\n${RULES}`,
  },
  {
    name: 'field-day', title: 'Design the festival lineup',
    prompt: `Redesign index.html, the page for a one-day music festival. Make it feel like a bold screen-printed poster with two or three flat ink colors, very large type and simple geometric artwork, while the two-stage schedule stays quick to scan by time. The date, place, price and ticket link must be obvious.\n\n${RULES}`,
  },
  {
    name: 'plant-ledger', title: 'Redesign the plant tracker',
    prompt: `Redesign index.html, a houseplant care app. The three plants that need water today must be the first and largest thing on the page, each with its own simple botanical SVG drawing that looks like that species. Show the other three smaller, with how long until the next watering as a visual scale. Calm, light and precise, like a botanical notebook.\n\n${RULES}`,
  },
];
