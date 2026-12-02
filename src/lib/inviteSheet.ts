import qrcode from 'qrcode-generator';

/**
 * The printable invite: one letter-size page with the wordmark, a record sliding out of its sleeve,
 * who it's for, a note, and a QR code of the group's invite link with the link and code written out
 * under it. Plain HTML, so the web prints it from a hidden frame and the phone through expo-print
 * (printHtml.ts). Colors are the light theme's (theme.ts) written out, since paper has no dark mode.
 */
export interface InviteSheet {
  to: string;
  note: string;
  /** The line at the bottom, as typed ("Love, Frankie"). */
  signoff: string;
  groupName: string;
  link: string;
  code: string;
}

const ink = '#221C2E';
const soft = '#5E566B';
const paper = '#FBF6EC';
const border = '#E6DCCB';
const accent = '#A12BB0';
const mint = '#3DDBAE';
const pink = '#F08CFF';
const record = '#18141F';
const groove = '#2E2838';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** The QR code as one SVG path, so it scales to any size without blurring. */
export function qrSvg(text: string, px: number): string {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  const quiet = 2;
  let d = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c + quiet} ${r + quiet}h1v1h-1z`;
  const size = n + quiet * 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges" role="img" aria-label="QR code for the invite link"><rect width="${size}" height="${size}" fill="#fff"/><path d="${d}" fill="${ink}"/></svg>`;
}

/** A wave like the wordmark's (Wordmark.tsx), `humps` long. */
function wave(sizePx: number, humps: number) {
  const w = sizePx * 0.42;
  const h = sizePx * 0.3;
  const stroke = sizePx * 0.11;
  let d = `M ${stroke} ${h / 2 + stroke / 2}`;
  for (let i = 0; i < humps; i++) d += ` q ${w / 4} ${-h / 2} ${w / 2} 0 t ${w / 2} 0`;
  return `<svg width="${w * humps + stroke * 2}" height="${h + stroke}" style="margin-bottom:${sizePx * 0.12}px"><path d="${d}" stroke="${accent}" stroke-width="${stroke}" stroke-linecap="round" fill="none"/></svg>`;
}

function wordmark(sizePx: number) {
  const gap = `gap:${sizePx * 0.06}px`;
  return `<div class="wordmark" style="font-size:${sizePx}px">
  <div class="wm-line" style="${gap}"><span>Record</span>${wave(sizePx, 4)}</div>
  <div class="wm-line" style="${gap};margin-left:${sizePx * 0.5}px">${wave(sizePx, 1)}<span>mendations</span></div>
</div>`;
}

/** A sleeve with the record halfway out of it, tilted a little like a present being opened. */
function sleeveAndRecord() {
  const grooves = [0.92, 0.82, 0.72, 0.62, 0.52].map((k) => `<circle cx="0" cy="0" r="${100 * k}" fill="none" stroke="${groove}" stroke-width="1.6"/>`).join('');
  const stripes = [0, 1, 2, 3, 4, 5].map((i) => `<rect x="0" y="${22 + i * 30}" width="200" height="12" fill="${i % 2 ? pink : mint}" opacity="0.9"/>`).join('');
  return `<svg viewBox="0 0 360 230" width="360" height="230" aria-hidden="true">
  <g transform="translate(230 115) rotate(-8)">
    <circle cx="0" cy="0" r="100" fill="${record}"/>${grooves}
    <circle cx="0" cy="0" r="34" fill="${pink}"/>
    <circle cx="0" cy="0" r="20" fill="none" stroke="${mint}" stroke-width="6"/>
    <circle cx="0" cy="0" r="4" fill="${record}"/>
  </g>
  <g transform="translate(16 15) rotate(-3 100 100)">
    <rect x="0" y="0" width="200" height="200" rx="10" fill="${ink}"/>
    <clipPath id="sleeve"><rect x="0" y="0" width="200" height="200" rx="10"/></clipPath>
    <g clip-path="url(#sleeve)">${stripes}</g>
    <rect x="0" y="0" width="200" height="200" rx="10" fill="none" stroke="${ink}" stroke-width="3"/>
  </g>
</svg>`;
}

/** The link without its https://, allowed to wrap only after a slash so no word is split. */
function linkHtml(link: string) {
  return esc(link.replace(/^https?:\/\//, '')).replace(/\//g, '/<wbr>');
}

export function inviteSheetHtml(s: InviteSheet): string {
  const to = s.to.trim();
  const note = s.note.trim();
  const signoff = s.signoff.trim();
  const noteHtml = note
    .split(/\n{2,}/)
    .map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`)
    .join('');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(to ? `An invite for ${to}` : 'An invite to Recordmendations')}</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,500;12..96,600;12..96,800&display=block" rel="stylesheet">
<style>
  @page { size: letter; margin: 0; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  html, body { margin: 0; padding: 0; background: ${paper}; }
  body { font-family: 'Bricolage Grotesque', 'Avenir Next', 'Helvetica Neue', system-ui, sans-serif; color: ${ink}; }
  .page { width: 8.5in; height: 11in; padding: 0.7in 0.8in 0.6in; display: flex; flex-direction: column; overflow: hidden; position: relative; background: ${paper}; }
  .page::before { content: ''; position: absolute; inset: 0.3in; border: 2px solid ${border}; border-radius: 18px; pointer-events: none; }
  .wordmark { font-weight: 800; line-height: 1.05; letter-spacing: -0.03em; }
  .wm-line { display: flex; align-items: flex-end; }
  .art { margin: 0.35in 0 0.15in -0.05in; }
  .for { font-size: 15pt; font-weight: 600; color: ${soft}; margin: 0; }
  h1 { font-size: 54pt; font-weight: 800; letter-spacing: -0.03em; line-height: 1; margin: 2pt 0 0; }
  .note { font-size: 16pt; font-weight: 500; line-height: 1.4; margin-top: 16pt; max-width: 6.2in; }
  .note p { margin: 0 0 8pt; }
  .what { font-size: 12.5pt; font-weight: 500; line-height: 1.45; color: ${soft}; margin: 14pt 0 0; max-width: 6in; }
  .spacer { flex: 1; }
  .join { display: flex; align-items: center; gap: 0.35in; padding: 0.25in; background: #fff; border: 2px solid ${border}; border-radius: 16px; }
  .join svg { flex: none; }
  .steps { font-size: 12.5pt; line-height: 1.45; }
  .steps b { font-weight: 800; font-size: 15pt; display: block; margin-bottom: 4pt; }
  .link { font-weight: 600; color: ${accent}; }
  .code { display: inline-block; margin-top: 6pt; font-weight: 800; letter-spacing: 0.12em; background: ${mint}; padding: 1pt 6pt; border-radius: 4px; }
  .from { margin-top: 0.3in; font-size: 18pt; font-weight: 800; text-align: right; }
  .from span { background: ${pink}; padding: 0 6pt; border-radius: 4px; }
  @media screen { body { padding: 24px 0; } .page { margin: 0 auto; box-shadow: 0 2px 16px rgba(20, 14, 28, 0.12); } }
  @media print { body { padding: 0; } .page { box-shadow: none; } }
</style>
</head>
<body>
<div class="page">
  ${wordmark(34)}
  <div class="art">${sleeveAndRecord()}</div>
  ${to ? `<p class="for">An invite for</p><h1>${esc(to)}</h1>` : `<h1>You're invited</h1>`}
  ${noteHtml ? `<div class="note">${noteHtml}</div>` : ''}
  <p class="what">Join ${esc(s.groupName)} on Recordmendations, where we pick music for each other.</p>
  <div class="spacer"></div>
  <div class="join">
    ${qrSvg(s.link, 150)}
    <div class="steps">
      <b>Point your phone's camera here</b>
      Or go to <span class="link">${linkHtml(s.link)}</span><br>
      <span class="code">${esc(s.code)}</span> is the invite code.
    </div>
  </div>
  ${signoff ? `<div class="from"><span>${esc(signoff)}</span></div>` : ''}
</div>
</body>
</html>`;
}
