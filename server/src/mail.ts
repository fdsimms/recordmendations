import { randomUUID } from 'node:crypto';

export interface Email {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

export interface Mailer {
  send(email: Email): Promise<void>;
}

/** Sends an email nobody waits for. `what` is the kind it is ("drop"), for the server's log when it fails. */
export function sendLater(mailer: Mailer, what: string, email: Email) {
  mailer.send(email).catch((e: unknown) => console.error(`${what} email failed`, e));
}

/** How far apart emails go, so many at once (everyone's album at the drop hour) stay under the 10 requests a second Resend takes from one account. */
const GAP_MS = 125;
/** Tries for an email Resend didn't answer about, or had a problem with. */
const TRIES = 3;
/** The longest one waits for Resend to take more. Told to wait longer than this, the day's limit is probably used up. */
const LONGEST_WAIT_MS = 60_000;

const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/**
 * Sends through Resend's HTTP API (https://resend.com/docs/api-reference/emails/send-email). Emails wait in line, and one
 * it doesn't take is tried again: a day's album and a reminder are noted as sent before they go (`notified_at`,
 * `nudges_sent`), so one that's lost is lost for good. That can take a minute, so only the sign-in code's sender waits for it.
 */
export class ResendMailer implements Mailer {
  apiKey: string;
  from: string;
  line: Promise<void> = Promise.resolve();
  nextAt = 0;
  constructor(apiKey: string, from: string) {
    this.apiKey = apiKey;
    this.from = from;
  }
  /** Resolves when it's this email's turn. */
  turn(): Promise<void> {
    this.line = this.line.then(async () => {
      while (Date.now() < this.nextAt) await sleep(this.nextAt - Date.now());
      this.nextAt = Date.now() + GAP_MS;
    });
    return this.line;
  }
  async send(email: Email) {
    const started = Date.now();
    // The same for every try, so one that went out before its answer was lost isn't sent twice.
    const key = randomUUID();
    let tries = 0;
    for (;;) {
      await this.turn();
      let res: Response;
      try {
        res = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: { Authorization: `Bearer ${this.apiKey}`, 'Content-Type': 'application/json', 'Idempotency-Key': key },
          body: JSON.stringify({ from: this.from, to: [email.to], subject: email.subject, text: email.text, html: email.html }),
          signal: AbortSignal.timeout(10_000),
        });
      } catch (e) {
        if (++tries >= TRIES) throw e;
        await sleep(tries * 1000);
        continue;
      }
      if (res.ok) return;
      const problem = new Error(`Resend answered ${res.status}: ${(await res.text()).slice(0, 300)}`);
      if (res.status === 429) {
        // Too many: everyone in line waits, or they'd be refused too.
        const wait = (Number(res.headers.get('retry-after')) || 1) * 1000;
        if (Date.now() + wait - started > LONGEST_WAIT_MS) throw problem;
        this.nextAt = Math.max(this.nextAt, Date.now() + wait);
      } else {
        if (res.status < 500 || ++tries >= TRIES) throw problem;
        await sleep(tries * 1000);
      }
    }
  }
}

/** For local development and tests: keeps each email and prints it instead of sending it. */
export class LogMailer implements Mailer {
  sent: Email[] = [];
  quiet: boolean;
  constructor(quiet = false) {
    this.quiet = quiet;
  }
  async send(email: Email) {
    this.sent.push(email);
    if (!this.quiet) console.log(`\n--- email to ${email.to}: ${email.subject}\n${email.text}\n---\n`);
  }
}

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** The app's look in an email: a title, a few lines, one button, and the link written out under it. */
export function layout(opts: { heading: string; lines: string[]; button?: { label: string; url: string }; image?: string | null; footer?: string }): string {
  const { heading, lines, button, image, footer } = opts;
  return `<!doctype html><html><body style="margin:0;background:#fbf6ec;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;color:#221c2e">
<div style="max-width:480px;margin:0 auto;padding:32px 24px">
<div style="font-weight:800;font-size:18px;letter-spacing:-0.3px;margin-bottom:24px">Record<span style="color:#d94fd9">~</span>mendations</div>
${image ? `<img src="${escape(image)}" width="240" height="240" alt="" style="display:block;border-radius:12px;margin-bottom:20px">` : ''}
<h1 style="font-size:22px;line-height:1.25;margin:0 0 12px">${escape(heading)}</h1>
${lines.map((l) => `<p style="font-size:16px;line-height:1.5;margin:0 0 12px">${escape(l)}</p>`).join('\n')}
${button ? `<p style="margin:24px 0"><a href="${escape(button.url)}" style="display:inline-block;background:#221c2e;color:#fbf6ec;text-decoration:none;font-weight:700;padding:12px 20px;border-radius:999px">${escape(button.label)}</a></p><p style="font-size:13px;color:#6b6478;word-break:break-all">${escape(button.url)}</p>` : ''}
${footer ? `<p style="font-size:13px;color:#6b6478;margin-top:32px">${escape(footer)}</p>` : ''}
</div></body></html>`;
}
