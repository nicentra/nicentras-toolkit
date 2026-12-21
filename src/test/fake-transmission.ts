// The stand-in Transmission of `transmission.ts` in place of `fetch`, for a
// unit test: what is asked of its address it answers, and anything else is
// the test's to answer.
import { vi } from "vitest";
import {
  type TransmissionOptions,
  type TransmissionStandIn,
  standInTransmission,
} from "./transmission";

/**
 * Put a stand-in Transmission at `url` in place of `fetch` for the test.
 * What is asked of another address is `others`'s to answer, or refused as
 * by a network that has no such host.
 */
export function fakeTransmission(
  url: string,
  options: TransmissionOptions = {},
  others: (address: string, init: RequestInit) => Promise<Response> | Response = () => {
    throw new TypeError("NetworkError when attempting to fetch resource.");
  },
): TransmissionStandIn & { requests: { address: string; init: RequestInit }[] } {
  const transmission = standInTransmission(options);
  const requests: { address: string; init: RequestInit }[] = [];
  vi.stubGlobal("fetch", async (input: URL | string, init: RequestInit = {}) => {
    const address = String(input);
    requests.push({ address, init });
    if (address !== url) return others(address, init);
    const headers = new Headers(init.headers);
    const answered = await transmission.answer({
      header: (name) => headers.get(name),
      body: typeof init.body === "string" ? init.body : "",
    });
    return new Response(answered.body, {
      status: answered.status,
      headers: answered.headers,
    });
  });
  return Object.assign(transmission, { requests });
}
