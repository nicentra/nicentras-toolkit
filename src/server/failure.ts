// What went wrong with a server of the owner's, in words that may be said
// wherever the asking came from: no address, no key and no password is ever in
// one.

/** What went wrong, in words that may be said. */
export class Failure extends Error {
  override name = "Failure";
}

/** What an error says where it may be said: a `Failure`'s words, and nothing of any other. */
export function wordsOf(error: unknown): string {
  return error instanceof Failure
    ? error.message
    : "Something went wrong in the extension.";
}
