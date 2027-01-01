/** A moment in words, as the options page and the popup say one: "Jan 1, 2027, 9:05 AM". */
export const when = (at: number): string =>
  new Date(at).toLocaleString("en", { dateStyle: "medium", timeStyle: "short" });
