/**
 * Reading tags out of a page or a feed. A file from someone else can be long and unfinished, and a
 * pattern like /<item[^>]*>[\s\S]*?<\/item>/g rereads the rest of it for every tag that never ends,
 * which holds up the server for minutes on a big one. This goes through the text once, and stops at
 * the first tag that never ends.
 */

/** Every `<name ...>` in the text, in order, with what is inside it up to its closing tag when `withBody`. */
export function* tags(text: string, name: string, withBody = false): Generator<{ open: string; body: string }> {
  const start = new RegExp(`<${name}(?=[\\s>])`, 'gi');
  const close = new RegExp(`</${name}>`, 'gi');
  for (let m = start.exec(text); m; m = start.exec(text)) {
    const opened = text.indexOf('>', m.index) + 1;
    if (opened === 0) return;
    let closed = opened;
    if (withBody) {
      close.lastIndex = opened;
      const c = close.exec(text);
      if (!c) return;
      closed = c.index;
    }
    yield { open: text.slice(m.index, opened), body: text.slice(opened, closed) };
    start.lastIndex = closed;
  }
}

/** The text with its tags taken out. A "<" that starts another tag first isn't part of one. */
export const withoutTags = (text: string) => text.replace(/<[^<>]+>/g, '');
