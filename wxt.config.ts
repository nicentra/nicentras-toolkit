import { defineConfig } from "wxt";

// https://wxt.dev/api/config.html
export default defineConfig({
  srcDir: "src",
  // Firefox is the only browser this is built for.
  browser: "firefox",
  manifestVersion: 3,
  // Nothing is imported behind the code's back: Biome and the type checker
  // see every import, and so does whoever reads a file.
  imports: false,
  modules: ["@wxt-dev/module-react"],
  manifest: {
    name: "Nicentra's Toolkit",
    icons: { 48: "icon.svg", 96: "icon.svg" },
    action: { default_icon: "icon.svg" },
    browser_specific_settings: {
      gecko: {
        // Mozilla ties a signed add-on to its id for good.
        id: "nicentras-toolkit@nicentra.dev",
        // The first version in which Firefox, on Android too, reads
        // `data_collection_permissions`.
        strict_min_version: "142.0",
        data_collection_permissions: { required: ["none"] },
      },
    },
  },
});
