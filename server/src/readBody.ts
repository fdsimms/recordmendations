import { HttpError } from './errors.ts';

/** Far more than anything the app sends. */
export const BODY_MAX_BYTES = 2_000_000;

/**
 * A request's body as text, read a piece at a time and dropped as soon as it passes the limit, so one
 * that's too big is never held in memory. Content-Length only saves starting on it: a request can
 * leave it out or state it wrong, so what arrives is counted either way.
 */
export async function readBody(req: Request, max = BODY_MAX_BYTES): Promise<string> {
  const tooBig = new HttpError(413, 'That is too big to send.');
  if (Number(req.headers.get('Content-Length')) > max) throw tooBig;
  if (!req.body) return '';
  const reader = req.body.getReader();
  const decoder = new TextDecoder();
  let text = '';
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.byteLength;
    if (size > max) {
      void reader.cancel().catch(() => undefined);
      throw tooBig;
    }
    text += decoder.decode(value, { stream: true });
  }
}
