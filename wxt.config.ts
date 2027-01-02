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
  vite: () => ({
    // The pages are styled as Media Toolkit's are, with Tailwind (src/ui/theme.css).
    plugins: [tailwindcss()],
    // What the pages share (React, Base UI, src/ui) is one chunk, named after
    // what it is: left to itself, the bundler names it after the first module
    // in it, which was `popup` once and `theme` since (#18).
    build: {
      rolldownOptions: {
        output: { codeSplitting: { groups: [{ name: "shared", minShareCount: 2 }] } },
      },
    },
  }),
  manifest: {
    name: "Nicentra's Toolkit",
    icons: { 48: "icon.svg", 96: "icon.svg" },
    action: { default_icon: "icon.svg" },
    // Every tool: what it keeps (`storage`). Media Toolkit: a site's cookies,
    // the page's storage it reads from an open tab of the site or from a
    // hidden one it opens for it (`tabHide`), and the containers' names, to
    // read a site signed in to in a container tab (`stores.ts`). Firefox takes
    // `contextualIdentities` only as a required permission; it adds no line to
    // the note at install, and it turns container tabs on.
    //
    // Danbooru nHanced, EH nHanced, Twitter nHanced, Pixiv nHanced and Shoko
    // nHanced ask for nothing here: each content script names its sites in its own
    // `matches` (`entrypoints/<tool>.content.ts`), which Firefox asks the
    // owner for when the extension is installed or updated to a version that
    // first has them.
    //
    // Danbooru nHanced: sharing a post's source from the preview works in one
    // tab of the background script's, which Firefox keeps out of the tab
    // strip (`tabHide`, `src/background/hidden-tab.ts`). Firefox names it at
    // install, "Hide and show browser tabs", and asks the owner for it at the
    // update that brings it.
    //
    // Media Toolkit: a site whose session changed is sent by itself, where the
    // owner turned that on, a while after the change, and tried again where the
    // app was not there: an alarm starts the background script for it
    // (`alarms`, `media-toolkit/to-send.ts`). Firefox asks the owner nothing for
    // it, neither at install nor at the update that brings it.
    //
    // Twitter nHanced: "Search on Danbooru" in Firefox's own right-click menu
    // on Twitter (`menus`, `twitter-nhanced/search.ts`). Firefox asks the
    // owner nothing for it either.
    permissions: [
      "storage",
      "cookies",
      "scripting",
      "contextualIdentities",
      "tabHide",
      "alarms",
      "menus",
    ],
    host_permissions: [
      // Media Toolkit: the app on this machine, called over http:// here and
      // nowhere else (`address.ts`). With these, the browser hands its answers
      // over without CORS; the app at any other address, over https://, is an
      // optional host permission, asked from the click on "Connect". EH
      // nHanced reaches Transmission and qBittorrent at their default
      // addresses under `http://localhost/*` too; any other address of theirs
      // is an optional host permission, asked from a click on the options
      // page, and so are LANraragi's and Shoko nHanced's Shoko's.
      "http://127.0.0.1/*",
      "http://localhost/*",
      "http://[::1]/*",
      // EH nHanced: the site's API, which the background script asks for the
      // artists it suggests as the owner types one, and for a gallery's title
      // and versions (`eh-nhanced/gdata.ts`); and the site's tracker, which it
      // downloads a gallery's torrent from with the browser's cookies, to send
      // it to Transmission or qBittorrent (`eh-nhanced/torrent.ts`).
      "https://api.e-hentai.org/*",
      "https://ehtracker.org/*",
      // Shoko nHanced: AniList's public API, which the background script asks
      // for a series' number on MyAnimeList (`shoko-nhanced/anilist.ts`), so
      // that its answer is handed over whatever it says of CORS.
      "https://graphql.anilist.co/*",
      // Pixiv nHanced needs none to ask pixiv whether a work is bookmarked
      // from the background script (`pixiv-nhanced/on-pixiv.ts`): its content
      // script's `matches` is that leave, as Danbooru nHanced's is for the
      // site's API.
    ],
    // Media Toolkit: leave to read a site is asked for that site, from a click
    // on the options page, never for every site at install; and so is leave to
    // reach the app at an address that is not on this machine. EH nHanced:
    // leave to reach Transmission, qBittorrent and LANraragi at the addresses
    // the owner gives, likewise, and so is Shoko nHanced's to reach Shoko.
    optional_host_permissions: ["*://*/*"],
    // EH nHanced: the owner's Transmission, qBittorrent and LANraragi can be at
    // an http:// address of another machine at home. Firefox's own policy for an extension
    // of Manifest V3 is `script-src 'self'; upgrade-insecure-requests`, which
    // makes https:// of every such address, where nothing answers. This is the
    // same without that. What may be asked over http:// at all is each tool's
    // rule: Media Toolkit takes this machine's alone (`address.ts`).
    content_security_policy: {
      extension_pages: "script-src 'self'; object-src 'self'",
    },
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
        // Firefox, on Android too, reads `data_collection_permissions` from
        // 142, and lists storage's keys without their values
        // (`storage.local.getKeys`) from 143: Twitter nHanced's record lists
        // its own that way in Twitter's page (#81).
        strict_min_version: "143.0",
        // Mozilla counts as transmission whatever is "handled outside the
        // add-on or the local browser", and names no exception for the site
        // the owner is on.
        // - Media Toolkit sends a site's session (its cookies, the browser's
        //   user agent, values of the page's storage) to the app, on a click,
        //   and by itself when it changes where the owner turned that on. The
        //   app is the owner's, on this machine or at the https:// address they gave,
        //   but a session is authentication information.
        //   So are Transmission's user name and password, which EH nHanced
        //   sends to the owner's Transmission with each request to it, and
        //   the API keys of their qBittorrent and their LANraragi, each of
        //   which it sends there, and that of their Shoko, which Shoko
        //   nHanced sends there.
        // - EH nHanced sends what is typed into the query builder's artist
        //   field to the site's API, for the tags it suggests: a search term,
        //   entered to search the site's tags, sent to the site that is
        //   searched, as its own page sends it.
        // - EH nHanced sends a gallery's torrent, downloaded from the site's
        //   tracker, and a name made of the gallery's title to the owner's
        //   Transmission or qBittorrent, which may be on another machine, when
        //   the owner clicks the torrent's button: what the site serves, its content.
        //   So are the numbers and tokens of galleries that it sends to the
        //   site's API, to tell which are versions of one: those a page of the
        //   site lists, and those the owner's library names as its sources.
        // - Danbooru nHanced has the post or the work a post's source names
        //   (its id, read from Danbooru's answer) sent to Twitter or to pixiv,
        //   as the address of the page Twitter nHanced or Pixiv nHanced opens
        //   there, when the owner clicks the preview's share button; and of a
        //   work, as the address Pixiv nHanced asks whether it is bookmarked,
        //   as the preview shows it: what Danbooru's page shows, its content.
        //   The like, the retweet, the bookmark and the follow are Twitter's and
        //   pixiv's own requests on their own pages, as the owner's are.
        // - Twitter nHanced has a post's id sent to Danbooru, as the address
        //   of the search it opens there, when the owner chooses "Search on
        //   Danbooru" on the post's picture: Twitter's content likewise.
        // - Shoko nHanced sends AniList's API the number of the series whose
        //   page of AniList the owner opened, and the owner's Shoko AniDB's
        //   number of the episode whose page they opened there: what the page
        //   they are on is, its content. What it looks up by a title is
        //   looked up in the browser.
        // Nothing else is collected.
        data_collection_permissions: {
          required: ["authenticationInfo", "searchTerms", "websiteContent"],
        },
      },
    },
  },
});
