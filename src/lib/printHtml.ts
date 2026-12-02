import * as Print from 'expo-print';

/** Opens the system print dialog for a page of HTML (it can also save a PDF). printHtml.web.ts is the web's. */
export async function printHtml(html: string): Promise<void> {
  await Print.printAsync({ html });
}
