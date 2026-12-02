/**
 * Prints a page of HTML from a hidden frame, so the browser's print dialog shows only that page and no
 * pop-up blocker gets in the way. Waits for its fonts first, or the first print comes out in the
 * fallback font.
 */
export async function printHtml(html: string): Promise<void> {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
  document.body.appendChild(frame);
  try {
    await new Promise<void>((resolve) => {
      frame.onload = () => resolve();
      frame.srcdoc = html;
    });
    const win = frame.contentWindow;
    if (!win) return;
    await Promise.race([win.document.fonts.ready, new Promise((r) => setTimeout(r, 3000))]);
    win.focus();
    win.print();
  } finally {
    // print() returns once the dialog closes; Safari returns early, so give it a moment.
    setTimeout(() => frame.remove(), 1000);
  }
}
