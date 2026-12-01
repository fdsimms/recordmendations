/** An error meant for a person: the API sends `message` as it is, with `status`. */
export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export const notFound = (what = 'That') => new HttpError(404, `${what} isn't there anymore. It may have been removed.`);
