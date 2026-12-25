// The tool's switch on the options page (`useKept` of `src/ui/use-kept.ts`):
// whether sites are sent by themselves. The address and the token are no such
// settings: they count once "Connect" was clicked and the app has answered.
import { type Kept, type KeptStore, useKept } from "@/ui/use-kept";
import { sendOnChange } from "./settings";

/** What is changed on the page at once, and kept. */
export type Switches = { sendOnChange: boolean };

const STORE: KeptStore<Switches> = {
  names: ["sendOnChange"],
  read: (_name, value) => value === true,
  getAll: async () => ({ sendOnChange: await sendOnChange.getValue() }),
  setSome: async (values) => {
    if (values.sendOnChange !== undefined)
      await sendOnChange.setValue(values.sendOnChange);
  },
  watch: (_name, heard) => sendOnChange.watch((on) => heard(on)),
};

export function useSwitches(): Kept<Switches> {
  return useKept(STORE);
}
