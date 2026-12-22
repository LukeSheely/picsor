import { z } from 'zod';

/** Every message PicsOr accepts. strictObject rejects any field not listed here. */

export const TOOLS = ['pi', 'claude', 'chatgpt'] as const;
export const MAX_VISUAL_CHARS = 400_000;

const title = z.string().trim().min(1).max(120);
const id = z.uuid();

const visual = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('svg'), content: z.string().min(1).max(MAX_VISUAL_CHARS) }),
  z.strictObject({ kind: z.literal('html'), content: z.string().min(1).max(MAX_VISUAL_CHARS) }),
  z.strictObject({ kind: z.literal('inbox'), name: z.string().min(1).max(200) }),
]);
export type Visual = z.infer<typeof visual>;

// Sent by the AI tools. The tool name comes from the token and the time from
// the server, so a sender can't claim to be another tool or fake a time.
export const startMessage = z.strictObject({ title });
export const piStartMessage = z.strictObject({ title, folder: z.string().min(1).max(500).optional() });
export const statusMessage = z.strictObject({ taskId: id, status: z.enum(['working', 'needs_me']) });
export const piStatusMessage = statusMessage.extend({ title: title.optional() });
export const finishMessage = z.strictObject({ taskId: id, visual: visual.optional() });

// Sent by the dashboard.
export const loginMessage = z.strictObject({ code: z.string().min(1).max(100) });
export const cardMessage = z.strictObject({ cardId: id });
export const pictureMessage = z.strictObject({ pictureId: id });
export const pinMessage = z.strictObject({ cardId: id, pinned: z.boolean() });
export const hideTitlesMessage = z.strictObject({ tool: z.enum(TOOLS), hidden: z.boolean() });
const folder = z.string().trim().min(1).max(500);
export const ignoreMessage = z.strictObject({ folder, ignored: z.boolean() });
export const pageMessage = z.strictObject({
  folder,
  address: z.url().max(300).refine((text) => {
    const url = new URL(text);
    return url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname) && !url.username && !url.password;
  }).nullable(),
});
export const emptyMessage = z.strictObject({});
