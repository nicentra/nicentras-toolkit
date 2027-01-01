// A stand-in LANraragi, as the unit tests' fake in place of `fetch`
// (`fakeLanraragi` of `fake-lanraragi.ts`) and the browser tests' server on
// 127.0.0.1 (`standInLanraragi` of `tests/e2e/stand-ins.ts`) answer: the list
// of its archives, asked with its API key in the `Authorization` header
// where it has one, and the page an archive is read on. It writes down what
// arrived. Its fields are those of LANraragi 0.9.82; it needs no test
// runner.
import { FIRST, GALLERY } from "./e-hentai.ts";

/** An archive as LANraragi lists it, of which the tool reads the id, the file's name and the tags. */
export type StandInArchive = {
  arcid: string;
  title: string;
  filename: string;
  tags: string;
};

/** An archive's id of the stand-in: 40 digits. */
export const archiveId = (number: number): string => String(number).padStart(40, "0");

/** An archive of the tests, whose id is made of `number`. */
export const archive = (
  number: number,
  { tags = "", filename = "" }: { tags?: string; filename?: string } = {},
): StandInArchive => ({
  arcid: archiveId(number),
  title: `A title that nothing keeps, ${number}`,
  filename,
  tags,
});

/**
 * Its archives: the made-up gallery, by a tag; the first version of the
 * updated one, by its file's name; and two whose gallery nothing tells.
 */
export const ARCHIVES: readonly StandInArchive[] = [
  archive(1, {
    tags: `artist:made-up artist, source:e-hentai.org/g/${GALLERY.gid}/${GALLERY.token}, language:english`,
  }),
  archive(2, { filename: `${FIRST.title} [GID ${FIRST.gid} GT ${FIRST.token}]` }),
  archive(3),
  archive(4, { tags: "source:example.org/g/1300005/a1b2c3d4e5" }),
];

export type LanraragiOptions = {
  archives?: readonly StandInArchive[];
  /** Its API key, where it asks for one. */
  apiKey?: string;
};

/** A request as it arrived. */
export type LanraragiArrival = { path: string; authorization: string | null };

export type LanraragiStandIn = {
  arrived: LanraragiArrival[];
  /** What it has: a test can change it. */
  archives: readonly StandInArchive[];
  answer(
    path: string,
    header: (name: string) => string | null,
  ): { status: number; type: string; body: string };
};

/** A stand-in LANraragi with `options`. */
export function standInLanraragi({
  archives = ARCHIVES,
  apiKey,
}: LanraragiOptions = {}): LanraragiStandIn {
  const arrived: LanraragiArrival[] = [];
  const standIn: LanraragiStandIn = {
    arrived,
    archives,
    answer(path, header) {
      const authorization = header("Authorization");
      arrived.push({ path, authorization });
      const json = (status: number, value: unknown) => ({
        status,
        type: "application/json",
        body: JSON.stringify(value),
      });
      if (path.startsWith("/reader?id="))
        return {
          status: 200,
          type: "text/html",
          body: "<!doctype html><title>The stand-in's reader</title><p>An archive.</p>",
        };
      if (path !== "/api/archives") return json(404, { error: "Not found" });
      if (apiKey !== undefined) {
        const bytes = new TextEncoder().encode(apiKey);
        if (authorization !== `Bearer ${btoa(String.fromCharCode(...bytes))}`)
          return json(401, {
            error: "This API is protected and requires login or an API Key.",
          });
      }
      return json(
        200,
        standIn.archives.map((one) => ({
          ...one,
          extension: "zip",
          isnew: "false",
          lastreadtime: 0,
          pagecount: 24,
          progress: 0,
          summary: "",
        })),
      );
    },
  };
  return standIn;
}
