/** The session token in the browser's local storage. Wrapped: private windows can refuse it. */
export const storage = {
  async get(key: string): Promise<string | null> {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  async set(key: string, value: string) {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // Signed in for this visit only.
    }
  },
  async remove(key: string) {
    try {
      window.localStorage.removeItem(key);
    } catch {
      // Nothing to remove.
    }
  },
};
