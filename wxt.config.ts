import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "wxt";

// https://wxt.dev/api/config.html
export default defineConfig({
  srcDir: "src",
  // Firefox is the only browser this is built for.
  browser: "firefox",
  manifestVersion: 3,
  // Nothing is imported behind the code's back: Oxlint and the type checker
  // see every import, and so does whoever reads a file.
  imports: false,
  modules: ["@wxt-dev/module-react"],
  // The pages are styled as Media Toolkit's are, with Tailwind (src/ui/theme.css).
  vite: () => ({ plugins: [tailwindcss()] }),
  manifest: {
    name: "Nicentra's Toolkit",
    icons: { 48: "icon.svg", 96: "icon.svg" },
    action: { default_icon: "icon.svg" },
    // Every tool: what it keeps (`storage`). Media Toolkit: a site's cookies,
    // the page's storage it reads from an open tab of the site or from one it
    // opens for it (which takes no permission of its own), and the
    // containers' names, to read a site signed in to in a container tab
    // (`stores.ts`). Firefox takes `contextualIdentities` only as a required
    // permission; it adds no line to the note at install, and it turns
    // container tabs on.
    //
    // Danbooru nHanced and EH nHanced ask for nothing here: each content
    // script names its sites in its own `matches`
    // (`entrypoints/<tool>.content.ts`), which Firefox asks the owner for
    // when the extension is installed or updated to a version that first has
    // them.
    permissions: ["storage", "cookies", "scripting", "contextualIdentities"],
    host_permissions: [
      // Media Toolkit: the app is called on this machine only (`address.ts`).
      // With these, the browser hands its answers over without CORS.
      "http://127.0.0.1/*",
      "http://localhost/*",
      "http://[::1]/*",
      // EH nHanced: the site's API, which the background script asks for the
      // artists it suggests as the owner types one (`eh-nhanced/messages.ts`).
      "https://api.e-hentai.org/*",
    ],
    // Media Toolkit: leave to read a site is asked for that site, from a click
    // on the options page, never for every site at install.
    optional_host_permissions: ["*://*/*"],
    browser_specific_settings: {
      gecko: {
        // Mozilla ties a signed add-on to its id for good.
        id: "nicentras-toolkit@nicentra.dev",
        // It is in no store, so Firefox asks here, about once a day, whether
        // there is a newer version: GitHub sends this address on to the file
        // of the newest release, which names that release's signed build
        // (`scripts/release/`). The releases have to be readable by anyone.
        update_url:
          "https://github.com/nicentra/nicentras-toolkit/releases/latest/download/updates.json",
        // The first version in which Firefox, on Android too, reads
        // `data_collection_permissions`.
        strict_min_version: "142.0",
        // Mozilla counts as transmission whatever is "handled outside the
        // add-on or the local browser", and names no exception for the site
        // the owner is on.
        // - Media Toolkit sends a site's session (its cookies, the browser's
        //   user agent, values of the page's storage) to the app. The app is
        //   on this machine, but a session is authentication information.
        // - EH nHanced sends what is typed into the query builder's artist
        //   field to the site's API, for the tags it suggests: a search term,
        //   entered to search the site's tags, sent to the site that is
        //   searched, as its own page sends it.
        // Nothing else is collected.
        data_collection_permissions: {
          required: ["authenticationInfo", "searchTerms"],
        },
      },
    },
  },
});
