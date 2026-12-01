/** Picking a text file. Only the web app offers it (Airtable exports are a laptop job); the phone pastes instead. */
export const canPickFile = false;
export async function pickTextFile(): Promise<string | null> {
  return null;
}
