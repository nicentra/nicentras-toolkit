// Ports between the extension's parts (`runtime.connect`, `runtime.onConnect`),
// which `fakeBrowser` does not implement. They are put in place of both
// before every test (`resetPorts`, of `setup.ts`), and a test says which
// sender the background script sees (`fakePorts`). A message posted on one
// end comes to the other a moment later, as between two processes, and a
// port that one end disconnects tells the other end.
import type { Browser } from "wxt/browser";
import { fakeBrowser } from "wxt/testing/fake-browser";

type Listener<A extends unknown[]> = (...args: A) => void;

function event<A extends unknown[]>() {
  const listeners = new Set<Listener<A>>();
  return {
    addListener: (listener: Listener<A>) => listeners.add(listener),
    removeListener: (listener: Listener<A>) => listeners.delete(listener),
    hasListener: (listener: Listener<A>) => listeners.has(listener),
    hasListeners: () => listeners.size > 0,
    fire: (...args: A) => {
      for (const listener of listeners) listener(...args);
    },
  };
}

/** One end of a port, and what the test sees of it. */
export type FakePort = Browser.runtime.Port & {
  /** Whether this end was disconnected, by itself or by the other end. */
  readonly closed: boolean;
};

/** One end of a port, with what the other end reaches it by. */
type End = {
  port: FakePort;
  onMessage: ReturnType<typeof event<[unknown, Browser.runtime.Port]>>;
  pair: (other: End) => void;
  closeFromOther: () => void;
};

function end(name: string, sender: Browser.runtime.MessageSender | undefined): End {
  const onMessage = event<[unknown, Browser.runtime.Port]>();
  const onDisconnect = event<[Browser.runtime.Port]>();
  let other: End | undefined;
  let closed = false;
  const port = {
    name,
    sender,
    get closed() {
      return closed;
    },
    onMessage,
    onDisconnect,
    postMessage(message: unknown) {
      if (closed) throw new Error("Attempt to postMessage on disconnected port");
      // A copy, as a message is structured-cloned between the parts.
      const copy = structuredClone(message);
      const to = other;
      setTimeout(() => {
        if (to && !to.port.closed)
          to.onMessage.fire(copy, to.port as Browser.runtime.Port);
      });
    },
    disconnect() {
      if (closed) return;
      closed = true;
      const to = other;
      setTimeout(() => to?.closeFromOther());
    },
  };
  return {
    port: port as unknown as FakePort,
    onMessage,
    pair(to: End) {
      other = to;
    },
    closeFromOther() {
      if (closed) return;
      closed = true;
      onDisconnect.fire(port as unknown as Browser.runtime.Port);
    },
  };
}

/** The ports of the test that runs: who connects, and the ends made so far. */
let ports: {
  sender: Browser.runtime.MessageSender | undefined;
  made: [FakePort, FakePort][];
};

/**
 * Put fresh ports in place of `runtime.connect` and `runtime.onConnect`,
 * which no test has connected or listened to yet: each `connect` reaches the
 * listeners of `onConnect` with the other end.
 */
export function resetPorts(): void {
  const onConnect = event<[Browser.runtime.Port]>();
  ports = { sender: undefined, made: [] };
  const connect = (info?: Browser.runtime.ConnectInfo) => {
    const name = info?.name ?? "";
    const near = end(name, undefined);
    const far = end(name, ports.sender);
    near.pair(far);
    far.pair(near);
    ports.made.push([near.port, far.port]);
    onConnect.fire(far.port as unknown as Browser.runtime.Port);
    return near.port as unknown as Browser.runtime.Port;
  };
  Object.assign(fakeBrowser.runtime, { onConnect, connect });
}

/**
 * Have the background script see `sender` as who connects, from now on in
 * the test: its tab need have only what the test is about (its
 * `cookieStoreId`). Gives back every pair of ends that was made: [the one
 * `connect` gave, the one the listeners of `onConnect` got].
 */
export function fakePorts(sender: object): {
  made: [FakePort, FakePort][];
} {
  ports.sender = sender as Browser.runtime.MessageSender;
  return { made: ports.made };
}
