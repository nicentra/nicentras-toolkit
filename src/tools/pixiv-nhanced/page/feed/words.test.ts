import { describe, expect, it } from "vitest";
import { countWords, markWords } from "./words";

// A Friday.
const NOW = new Date(2027, 0, 1, 23, 50).getTime();
const at = (...date: [number, number, number, number, number]) =>
  new Date(...date).getTime();

describe("the words of the last visit, by how long ago it was", () => {
  it.each([
    ["the same day", at(2027, 0, 1, 9, 5), "today at 09:05", "09:05", "09:05"],
    [
      "the day before",
      at(2026, 11, 31, 21, 40),
      "yesterday at 21:40",
      "yesterday",
      "yesterday at 21:40",
    ],
    [
      "this week",
      at(2026, 11, 26, 21, 40),
      "on Saturday at 21:40",
      "Saturday",
      "Saturday at 21:40",
    ],
    [
      "a week ago, another year",
      at(2026, 11, 25, 0, 0),
      "on 25 December 2026 at 00:00",
      "25 December 2026",
      "25 December 2026 at 00:00",
    ],
  ])("are right for %s", (_, before, mark, since, nothing) => {
    expect(markWords(before, NOW)).toBe(`You were here ${mark}`);
    expect(countWords({ fresh: 12, more: false }, before, NOW)).toBe(
      `12 new since ${since}`,
    );
    expect(countWords({ fresh: 0, more: false }, before, NOW)).toBe(
      `Nothing new since ${nothing}`,
    );
  });

  it("call the day before yesterday, minutes after midnight", () => {
    const now = at(2027, 0, 2, 0, 10);
    expect(markWords(at(2027, 0, 1, 23, 0), now)).toBe(
      "You were here yesterday at 23:00",
    );
  });

  it("leave out the year where it is this one", () => {
    expect(markWords(at(2027, 0, 1, 8, 0), at(2027, 2, 1, 8, 0))).toBe(
      "You were here on 1 January at 08:00",
    );
  });

  it("say that there are more, where no old work was come to, and nothing without a new one", () => {
    expect(countWords({ fresh: 1_060, more: true }, NOW, NOW)).toBe(
      "More than 1,060 new",
    );
    expect(countWords({ fresh: 0, more: true }, NOW, NOW)).toBeNull();
  });
});
