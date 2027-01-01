// The pictures a page's part loads with `new Image()`, as a test sees them:
// happy-dom loads none, so each is there, with the address it was given, until
// the test says what came of it (`load` or `error`).
import { vi } from "vitest";

/** Every `new Image()` from now on, in the order their addresses were set. */
export function madeImages() {
  const images: { image: HTMLImageElement; address: string }[] = [];
  const make = () => {
    const image = document.createElement("img");
    Object.defineProperty(image, "src", {
      get: () => image.getAttribute("src") ?? "",
      set: (address: string) => {
        image.setAttribute("src", address);
        images.push({ image, address });
      },
    });
    return image;
  };
  // What a constructor gives back takes the place of what it would have made.
  vi.stubGlobal("Image", new Proxy(class {}, { construct: make }));
  return { images };
}
