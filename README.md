# Nicentra's Toolkit

A Firefox extension that holds my own browser tools, among them what used to be my user scripts. Each tool has a page of its own on the options page, and a block of its own in the popup that the toolbar button opens where it has something to say there. The sidebar on the left of the options page moves between the tools, and lists the groups of settings of the tool shown, marking the one on screen; in a narrow window it is behind the button at the top left. The page's address names the tool shown (`#danbooru-nhanced`), and a group (`#danbooru-nhanced/saved-searches`). A group of settings folds away by a click on its heading, and stays folded until it is unfolded, on the next visit too; a folded group that has something to say about what stands in the way (a refused value, leave that Firefox does not give) shows unfolded while it does, and going to a group from the sidebar unfolds it. The field at the top of a tool's page finds a setting by what it is called or says, every word typed, and the entries of its lists: a saved search by its name or its query, a tag of EH nHanced's lists, a site by its name. What holds none of it is hidden while the field holds something, in the sidebar as well, and a folded group with something found shows unfolded until the field is emptied; what stands in the way is said whatever is typed. Escape empties the field.

It is built with [WXT](https://wxt.dev), React and TypeScript, for Firefox only (Manifest V3, Firefox 143 or newer).

Its pages look like a page of Media Toolkit, and are built the same way: Tailwind 4, the app's theme, Geist, [lucide](https://lucide.dev)'s icons and the app's [shadcn/ui](https://ui.shadcn.com) primitives on [Base UI](https://base-ui.com). The theme, the primitives and the blocks every tool's part is built from are in `src/ui`; each tool is a folder of its own in `src/tools`; `src/entrypoints` has the popup, the options page, the background script and a content script for each site a tool runs on, which only list the tools' parts. What a tool draws in a site's page is built for that page, with the tool's own style sheet, and none of this: the little that the tools share there, which has no look, is in `src/page`.

## Media Toolkit

The first tool sends the browser's session of a site to [Media Toolkit](https://github.com/nicentra/media-toolkit), my app that downloads with yt-dlp, so that the app can download what needs an account without a cookie file exported by hand. A session is the site's cookies, the browser's user agent and, for a site the app asks it for, values of the page's local storage.

- **Connect.** On the app's Settings page, make a token for the browser extension. Open the extension's options (the popup's "Options"), paste the app's address and the token, and click "Connect". On this machine the app may be at an `http://` address; anywhere else it has to be at an `https://` one, so that a session never crosses a network in the clear. For an address that is not `http://` on this machine, Firefox asks you for leave to reach its host as you click "Connect".
- **Send.** "Send sessions", in the popup or on the options page, sends every site the app wants, and says of each what came of it. A site the app can use but does not want yet, or one it does not list, is sent alone, from its own button on the options page.
- **Check.** A site the app can ask, and has a session of, has a "Check" button on the options page: the app asks the site who is signed in with the session it keeps. The site's row then says the answer and when it was asked, and keeps saying it until the site is checked or sent again, or the app keeps no session of it any more. A sending checks each site it sends where the app can, and that answer is kept the same way. The popup says which sites were not signed in when last checked, and which could not tell, or, where every one was signed in, that; it asks nothing for it.
- **Leave to read a site** is asked for each site, the first time it is sent from the options page; Firefox asks you then. The popup cannot ask: it says which sites still need it.
- Where the app wants a value of the site's page (OnlyFans' `bcTokenSha`), the extension reads it from a tab of the site that is open and loaded, in the same container as its session. A tab that Firefox has unloaded is left as it is, and not woken. Where no open tab gives the value, the extension opens the site in a hidden tab of its own, in that container, reads the value once the page has it, and closes the tab again, after at most 15 seconds. The first time the extension hides a tab, Firefox says so in a panel of its own (see "Danbooru nHanced"): choose "Keep Tabs Hidden". A tab you show from Firefox's "List all tabs" menu meanwhile is yours, and is left open. Where the page has no such value, sign in there and send again; where it could not be read, open the site in a tab and send again. The site's row on the options page says which values the session the app keeps came without, as the app says it, and why where the last sending found out, until the site is sent again with nothing missing.
- **Containers.** A site signed in to in a container tab is read from that container. Where it has cookies in more than one (no container and a container, or two containers), its row on the options page says which it is read from and lets you choose another; until you do, it is read from no container where that has cookies, else from the first container. A private window is never read. To name the containers, the extension needs the permission for them, which Firefox does not show at install and which keeps container tabs turned on.
- **Sending by itself.** Turned on under "Sending by itself" on the options page (it is off at first), the sites "Send sessions" sends are sent again by themselves when their session changes in the browser, as when you sign in anew: about a minute after the last change, and at the latest five minutes after the first. The popup then says "Last sent by itself". Such a sending opens no tab, and asks no site who is signed in, so the answer of an earlier check is gone with the session it was about. A site whose session changed and that the app has not taken yet says so in its row on the options page, and why:
  - The app was not there: it is tried again about every 15 minutes, after a restart of Firefox too, and when you open the popup or the options page.
  - The app refused it: it goes when you open the popup or the options page, with the site's next change, or with a click.
  - The app wants a value of the site's page, and no tab of the site is open and loaded to read it from: open one. It goes with the site's next change, or with a click.
  - The site would now be read from another container than its last session, as after a visit outside the container you are signed in to it in: choose the right one in its row, then send it with a click. From then on it goes by itself from there.
- While that is off, nothing is sent but on a click. Nothing is ever checked but on a click: a check is a request to the site with your session, which some sites count. Sessions go only to the app at the address you gave. The extension keeps the token and never a session; of a change it keeps the site's name and when it was, and of a sending which container each site was read from.
- A sending goes on when the popup closes, however long the app takes to check a session. Where Firefox was closed in the middle of one, the popup and the options page say that the last sending did not finish, and which of its sites the app had taken by then, so that only the others need sending again.

## Danbooru nHanced

My user script "Danbooru nHanced", brought over in parts. This part is what it does on [Danbooru](https://danbooru.donmai.us)'s front page, its lists of posts and a post's page:

- **The filter bar** over the search: the order, the rating, the date, your favourites (when you are signed in), and the menu of saved searches, in the order you choose. A search is sent in one written form, and a parenthesis typed is closed for you.
- **Saved searches**: the menu filters them as you type and marks the one you are on. "Save current…" saves the search under a name; "Manage…" opens the tool's settings.
- **What is new in them**: beside each saved search, the menu says how many posts came since you last opened it ("3 new", "nothing new"), and its button says how many of your searches had something new when you last looked. Opening a search takes its number away, in every tab. Danbooru is asked only while the menu is open, for the searches in sight in it, and an answer holds for ten minutes. A search you have not opened yet counts from the first time the menu shows it. Where there is no number, the search's tip says why. In a private window nothing of this is kept.
- **+ and −** beside the sidebar's tags search with the tag added or left out; a shift-click only edits the search.
- **The gear** at the top right of the page opens the tool's settings, in the tab where the options page is open already, if it is.
- **The preview**: rest the pointer on a thumbnail (a second, by default) and the post is shown over the page; or choose "Gallery" in the sidebar's Mode and click one. ← and →, or A and D, go from post to post, and on to the next or the previous page at the end of one; Esc or ↓ closes it, T shows the tags, C the card of the artist and R the picture's text (both below), Enter opens the post, F favourites it, W and S vote, E shares it (the share button, below), M turns a video's sound on or off and Space plays or pauses it. So the left hand alone goes through the posts, votes and shares. Its source has a button that copies the link, and the share button beside it (below). The two toggles in the filter bar turn the hover and the sound on and off.

- **The card of the artist** in the preview: rest the pointer on an artist's name in the bar, or press C, which keeps it open until C again. It shows the artist's other names and their own pages as Danbooru keeps them, Twitter, pixiv and Fanbox first, each account once, and those that are closed last, in grey and without a link; a button to all of their posts, with how many there are; and "Save this search", which saves a search of the artist among the saved searches, or says that there is one already. By the pointer it is the card of the name you point at, with C of every artist of the post. Kept open, it goes along to the next post's artist.

- **The text of a picture** in the preview: where Danbooru's users translated a picture, or its artist wrote something about it, the bar has a button "Text", with the number of notes. Press it, or R, and each note's place is marked on the picture with its words beside it, and the artist's words, translated where Danbooru has them so, stand in a panel beside or below the picture. Where there are too many words for that, as on a page of a manga, the places are numbered and the words stand in the panel in the same order; rest the pointer on a place to have its words there as well. It stays on from post to post, and the next time the preview opens, until you press it again. A note's bold, italic and links are kept, its colours and fonts are not.

- **The share button** in the preview, beside the source's copy button. Where the source is a post on Twitter, one click copies its link (at the address Twitter nHanced's settings say) and has Twitter nHanced like it, retweet it and follow its poster on Twitter. Where it is a work on pixiv, one click copies the work's link (at the address Pixiv nHanced's settings say; that of the work's fourth image, where the post is that one) and has Pixiv nHanced bookmark it and follow its artist on pixiv. Elsewhere it copies the source, and that is all. Pointing at the button says all of that before you click, the follow only where the other tool's settings have it follow. A note above the preview's bar says each step and what came of it; where something was not done, it is red and stays longer. A second click, on the button shown pressed, takes the like and the retweet, or the bookmark, back; a follow stays. E does what a click does, once however long it is held. It works from tabs outside containers and private windows, as it acts as the accounts signed in to Twitter and pixiv there.

- **The badge** right before the share button is a few small marks that say what you did with the source on its site already, Twitter or pixiv; a source elsewhere has none. On Twitter it shows a heart and the retweet's arrows, each lit in Twitter's colours where Twitter nHanced saw the post liked or retweeted in this browser, and dim where not. Pointing at it says so in words, and when: "On Twitter: seen liked and retweeted, 2 hours ago". "Seen" means seen in a tab of Twitter in this browser, however it was done there: by hand, with Twitter nHanced's button, or by a share from the preview. A post you liked on your phone and have not seen here since shows as "not seen liked or retweeted in this browser", which is not the same as not liked. Where the post was seen liked and retweeted, the share button is shown pressed, and a click takes the like and the retweet back. A like on Twitter in another tab, or a share from the preview, shows in the badge and the button at once. On pixiv it shows a heart, lit in pixiv's red where pixiv says the work is bookmarked and dim where it says not: the preview asks pixiv a moment after a post is shown, as the account signed in there outside containers, once for each work while the page is open, and a share or its undo from the preview shows at once. Where pixiv could not tell (signed out there, or no answer), there is no badge. Where the work is bookmarked, the share button is shown pressed, and a click takes the bookmark back.

The share is done in Twitter's or pixiv's own page, in one tab that the extension opens in the background and hides at once, so that the tab strip shows nothing of it. Shares in a row go through that tab one after the other, a note saying that a share waits for the one before it, and the tab is closed 30 seconds after the last one.

Firefox slows a tab that is not shown down, so that a share on Twitter took 15 to 20 seconds. While a share is under way, the extension has the page in its own hidden tab, and no other, run as fast as one that is shown, and the next share on Twitter goes on in the page that is open there already. Against the stand-in Twitter, whose page waits as Twitter's is thought to, a share went from 17 to 20 seconds down to under half a second, beside the time a page takes to load.

- While it is open, the hidden tab is in Firefox's "List all tabs" menu (the button with an arrow at the right end of the tab strip). A tab you show or close from there is yours: the extension leaves it alone, and opens another for the next share.
- Should Firefox quit while the tab is open, it may open it again at its next start, hidden, as it restores your tabs (after a crash, or where it opens the windows and tabs of before), and the extension does not close it then: close it from "List all tabs".
- The first time the extension hides its tab, Firefox says so in a panel of its own, "Access Your Hidden Tabs": "An extension, Nicentra's Toolkit, is hiding some of your tabs. You can still access all of your tabs from" the "List all tabs" button, which it puts into the tab strip. "Keep Tabs Hidden" keeps it so; "Disable Extension" turns the whole extension off. That is what Firefox 162 showed in the browser tests; Firefox's own code shows the panel again at the next hide until "Keep Tabs Hidden" is chosen, and shows the extension's hidden tabs again when the extension is turned off. Its "Learn more" link goes to Mozilla's page on it: https://support.mozilla.org/1/firefox/162.0.1/WINNT/en-US/extension-hiding-tabs

Its settings are on the tool's page of the extension's options page, and a change there shows in an open Danbooru tab at once: which controls the filter bar shows and in which order, the tags' buttons on or off, the preview's and its videos' settings, whether a picture's text is shown among them (a share on Twitter goes by Twitter nHanced's settings, and one on pixiv by Pixiv nHanced's), and the saved searches, added, renamed, edited, duplicated, deleted, put in order, and exported or imported as the script's file of saved searches.

The tool needs Firefox's leave to run on danbooru.donmai.us (see [Updates and new sites](#updates-and-new-sites)). Firefox also asks, at the update that brings the share button, to "Hide and show browser tabs", for the tab the share is done in. A share on pixiv, and the badge's heart, go through Pixiv nHanced and its leave to run on www.pixiv.net. Without the one for Danbooru, the tool's page says so and asks for it from a button; without the one for pixiv, a share on pixiv says so and does nothing there, and there is no badge.

The preview asks Danbooru itself, as its own page does, with your session there: for the posts with their notes and their artists' words, the artist once you open a card of them, your favourites and votes of them, and the favourite or the vote you give. The share button sends a post's or a work's number to Twitter or pixiv, as the address of the page it opens there, and the badge sends a work's number to pixiv, to ask whether it is bookmarked; the like, the retweet, the bookmark and the follow are those sites' own, made in their own pages.

The share button is built and tested against stand-ins of Danbooru, Twitter and pixiv. On the real sites, signed in to Twitter and pixiv outside containers, these are still to be tried from Danbooru's preview:

1. A post whose source is a post on Twitter: one click, then the note's words, how long it took, the like, the retweet and the follow on Twitter, the badge's marks lit one after the other, the link pasted somewhere, and nothing new in the tab strip. Then a second click: the like and the retweet are gone, the follow stays.
2. A post whose source is on pixiv: one click, then the bookmark and the follow on pixiv, and the work's link pasted. Then a second click: the bookmark is gone. Once more on a work of an artist you follow: the note says so, and nothing is unfollowed. Once with Pixiv nHanced's "Follow the artist" off.
3. A post whose source is elsewhere (a picture of `pbs.twimg.com`, another site): the source is copied, and nothing else happens.
4. The same from a Danbooru tab in a container: the link is copied, and the note says that sharing works from tabs outside containers.
5. Two posts on Twitter, the second shared within 30 seconds of the first: the second is through sooner, as Twitter is not loaded again. Then several shares in a row, on Twitter and on pixiv, each click right after the one before: each note says that its share waits for the one before it, then what came of it, and the tab strip shows nothing new all along.
6. During a share, the hidden tab in "List all tabs"; 30 seconds after the last share, gone from there.
7. Firefox's question at the update, which asks to "Hide and show browser tabs", and its panel "Access Your Hidden Tabs" at the first share.
8. Like and retweet a post on Twitter by hand, then open a Danbooru post whose source it is: the badge says it was seen liked and retweeted, and the share button is pressed.
9. A post whose source on Twitter you have never seen in this browser: the badge says it was not seen, its heart and arrows dim, and the share button is not pressed.
10. Share from Danbooru, then undo, and watch the badge: its heart and arrows lit, then dim again.
11. Forget what Twitter nHanced remembers, on its page of the options page: the badge of a post seen before says it was not seen.
12. A post whose source is a work you bookmarked on pixiv by hand: the badge's heart is red, it says "On pixiv: bookmarked", and the share button is pressed. One you have not bookmarked: the heart dim, "On pixiv: not bookmarked". Signed out of pixiv: no badge.
13. Share a work on pixiv from the preview, then undo: the heart red, then dim again, and the bookmark on pixiv gone.
14. With the left hand alone: D through a few posts, W on one, E, and the link pasted somewhere. E held down for a second or two: shared once, and not taken back.
15. A post that is a later image of a work on pixiv (its source ends in `_p3.jpg`, say): the share's link opens that image, and the note names it.

### Bringing over what the user script kept

What the script kept in Tampermonkey (its saved searches and its settings) is brought over once, on the tool's page of the options page, under "From the user script":

1. In Tampermonkey's dashboard, open the script "Danbooru nHanced", then its **Storage** tab. Tampermonkey may show that tab only in its advanced config mode. These steps are not yet tried on a real Tampermonkey.
2. Copy all of what the tab shows, and paste it into "Tampermonkey's values"; or save it in a file and pick that. Then click "Read".
3. The page says what it found: how many saved searches, and which settings. Choose whether the saved searches are merged into the list (a search whose name is there already takes the query brought over) or replace it, and click "Import". The settings found take the place of the extension's.
4. Turn the script off in Tampermonkey's dashboard, or Danbooru's pages get the script's bar and the extension's both.

The script's own export of its saved searches (`danbooru_saved_searches.json`) is taken too, there or under "Saved searches".

## EH nHanced

My user script "EH nHanced", brought over whole. On the search of [E-Hentai](https://e-hentai.org) and [ExHentai](https://exhentai.org), on a gallery's page and on its torrents:

- **The query builder**: a button left of Search opens it, ready to filter the content tags as you type. It reads the search, and offers your lists of artists, content tags, formats and languages, each tag with +, ~ and − to include it, make it optional or leave it out; the tags you search most come first. The artist field suggests your artists and the site's, as you type. A tag typed in, or one of the search, is saved to its list from there. It counts the search against the site's limits (200 characters, 5 tags included, 10 left out), and writes it into the search field, or searches with it.
- **The search** is sent in the script's written form, whether it was built or typed, and each search counts its content tags, formats and languages. The pages that follow a search count nothing.
- **Send from a list**: beside the site's green torrent arrow, in the search and in every other list of galleries, in each of its views, a button sends the gallery's torrent to your Transmission or qBittorrent in one click, and the row says how it goes. Where the gallery has several torrents, outdated ones counted, or only an outdated one, a pop-up in the page asks which. The site's own arrow still opens the site's window.
- **The torrents of a gallery**: on a gallery's page, "Torrent Download" opens that pop-up in place of the site's window: each torrent with its size, seeds, peers and date, and a button that sends it. A click with Ctrl, Shift, Alt or the middle button does what the site does, and "Open the site's window" in the pop-up opens the site's, which has the uploader's comment and the adding of a torrent.
- **Send to your torrent application**: on a gallery's torrents page, the ⤓ button before each torrent sends it to your Transmission or qBittorrent, whichever you chose in the settings, as those two do. The extension downloads the torrent with your sign-in to the site, adds it there, into the download folder of the settings where one is set, and renames it to the gallery's title (the Japanese one where the gallery has it), its id and token, and the torrent's own extension, with what Windows refuses in a file name written in its full-width form. The line under the link says how it goes, and what came of it. A gallery that replaced an older one has the older one's number in its torrents' addresses: the extension then asks the site's API whether the torrent is the gallery's, and sends no torrent of another. Send it from a tab outside containers and private windows: the torrent is downloaded with the cookies of those tabs, and a tab in a container sends nothing.
- **Marks before the titles**, in every list, in each of its views, and on a gallery's own page. A gallery has one, the first of these that is true:
  - **In your library**: your [LANraragi](https://github.com/Difegue/LANraragi) has it. A click on the mark opens it there, in a new tab.
  - **Newer than yours**: your LANraragi has an earlier version of it, and not this one. Its own page says which: "Newer than yours: you have the version of 2026-03-02".
  - **Sent today**, "Sent yesterday" and so on: you sent its torrent from here. It is what this extension sent, not what your torrent application has: a torrent added there by hand has no mark.

  A mark comes at once in every open tab, and a marked gallery can be sent all the same. A long title may end in "…" where its mark takes the room; pointing at it shows it whole.

- **To try it**: search for anything, and click the button beside a green arrow: the row says "Downloading torrent…", then "Added as …", the torrent is in your torrent application, and the title has the mark "Sent today". Then open a gallery with several torrents, click "Torrent Download", and send one from the pop-up.
- **The gear** at the bottom right of these pages opens the tool's settings, in the tab where the options page is open already, if it is.

Its settings are on the tool's page of the extension's options page, and a change there shows in an open E-Hentai tab at once: whether tags are sorted by how often you searched them; the four lists, filtered by the field at the top of the page, with their tags added and taken out, their scores reset and each list emptied; those of sending torrents; and LANraragi's.

- **Sending torrents**: "Torrent application" says which one you use, Transmission or qBittorrent, and the fields below it are that one's. The settings of the other are kept, so you can switch back. Each field is kept as you leave it. "Galleries you sent" says how many galleries it remembers for the marks, at most 10,000, and "Forget them" forgets them.
- **Transmission**: its RPC address (`http://localhost:9091/transmission/rpc` where it is left empty), the user name and password where its authentication is on, and the download folder. The password is kept unencrypted in the extension's storage, shown only as dots, and left out of exports. "Test connection" says the version of the Transmission it reached, and whether it speaks JSON-RPC or the older protocol, or what stood in the way.
- **qBittorrent**: the address of its own WebUI (`http://localhost:8080` where it is left empty), its API key, and the download folder. It has to be version 5.2 or newer. The key is in qBittorrent, in the application as in its WebUI, under Tools, Options, WebUI, "API Key": generate one there and copy it. It signs in in place of the user name and password, as qBittorrent does not take those from an extension. It is kept as Transmission's password is. "Test connection" says the version of the qBittorrent it reached, or what stood in the way.
- **LANraragi**: to have your library marked, type its address, such as `http://localhost:3000`, and its API key where it asks for one (it is in LANraragi's own settings), then click "Test connection", which says how many archives it has and of how many the gallery can be told. An archive's gallery is told by its tag, `source:e-hentai.org/g/…`, as LANraragi's E-Hentai plugin writes it, or else by its file's name, which has the gallery's number and token where you sent the torrent from here. LANraragi is asked again as you open a page of the site and the last answer is older than 15 minutes, or by "Ask again now"; where it does not answer, this group says so, and it is left alone for 5 minutes. Emptying the address forgets your library here. The key is kept as Transmission's password is, and neither it nor the address is ever put into the site's pages.

The tool needs Firefox's leave to run on e-hentai.org and exhentai.org, to reach api.e-hentai.org, and to download from ehtracker.org, where E-Hentai has its torrents (ExHentai has its own). Where one is missing, the tool's page says so, and asks for it from a button (see [Updates and new sites](#updates-and-new-sites)).

Transmission or qBittorrent at its default address, on this machine, needs no other leave. At any other address (a NAS, a seedbox), Firefox asks you for leave to reach its host the first time you click "Test connection", or "Allow it" above its address; until then, a torrent's button says so and sends nothing. LANraragi's address is asked for in the same way.

What you type into the artist field, from two letters on, is sent to the site's API (api.e-hentai.org), as the script sent it, for the artists it suggests, and a gallery's id is sent to it for the gallery's title and the list of its torrents; it is declared to Mozilla as search terms the extension sends. A torrent you send, and a name made of its gallery's title, go to your Transmission or qBittorrent, which may be on another machine; that is declared as website content. Transmission's user name and password go to Transmission with each request, as authentication information, and qBittorrent's API key goes to qBittorrent and LANraragi's to LANraragi likewise. Once you have given LANraragi's address, the numbers and tokens of your library's galleries, and of those a page lists, are sent to the site's API, without your account, which tells which are versions of one; that is website content too. In a private window nothing is asked or kept of the galleries you look at.

### Bringing over what the user script kept

What the script kept in Tampermonkey (its lists, the scores, its options and its Transmission settings, the password with them) is brought over once, on the tool's page of the options page, under "From the user script":

1. In Tampermonkey's dashboard, open the script "EH nHanced", then its **Storage** tab. Tampermonkey may show that tab only in its advanced config mode. These steps are not yet tried on a real Tampermonkey.
2. Copy all of what the tab shows, and paste it into "Tampermonkey's values"; or save it in a file and pick that. Then click "Read". The file of the script's own Export (its settings' "Download", `nexh-settings-….json`) is read as well, but holds no Transmission password.
3. The page says what it found: how many entries of each list, how many scores, and whether options and Transmission settings are there. Choose whether the lists and the scores are merged into yours (a tag is kept once, and keeps the larger of its two scores) or replace them, and click "Import". The options and the Transmission settings found take the place of the extension's.
4. Turn the script off in Tampermonkey's dashboard, or the search gets the script's builder and the extension's both, and each torrent two buttons.

"Export" writes the script's file of what the extension keeps, without the Transmission password, which the script's own import reads. What the script never had, as qBittorrent's settings and LANraragi's, is not in it.

## Twitter nHanced

A tool of the extension's own, on [Twitter](https://x.com):

- **The share button**, in each post's bar, right before the buttons at its right end: Grok in a timeline, "Share post" on a post's own page and beside a picture. It is always there. Twitter's own buttons stay where Twitter puts them; where there is too little room, as in the narrow panel beside a picture, they move over by the few pixels it lacks. It has the colour you chose for Twitter. One click copies the post's link, likes the post, retweets it and follows the poster, each where it is not done already, through Twitter's own buttons and menus; a note at the foot of the page says each step, then what came of it. Where something was not done, the note is dark with a red edge, says which step and why, and stays longer. A second click, on the button shown pressed, takes the like and the retweet back; the follow stays. The button is shown pressed wherever Twitter shows the post liked and retweeted, also where you did that by hand.
- **What it remembers**: each post it sees liked or retweeted in a tab of Twitter, and when, so that Danbooru nHanced's preview can show it (see "Danbooru nHanced"). It asks Twitter nothing for it: it writes down what the posts' bars show as you scroll. A post seen neither liked nor retweeted again is forgotten, and so are those seen longest ago, past 10,000.
- **The link** is the post's own, never that of a post it quotes, at x.com, or at fixupx.com or fixvx.com, which Discord shows with all of the post's pictures and videos.
- **"Search on" > "Danbooru"**, in Firefox's own right-click menu on a post's picture, its video or a link to a post: it opens Danbooru in a tab beside, with a search for the posts that have that post on Twitter as their source, so that Danbooru's tags say who is drawn. A new picture is often not on Danbooru yet: its page then shows no posts. Where the tool cannot tell which post a picture is from, as for some pictures in a quoted post, a note says so and nothing is opened. Firefox asks nothing for the item. Where Twitter shows a menu of its own in place of Firefox's, as it may on a video, Shift and a right-click opens Firefox's.
- Signed out, Twitter shows its other page, which has no button.

Its settings are on the tool's page of the extension's options page, and a change there shows in an open tab of Twitter at once: the link's address, and whether the poster is followed. Below them it says how many posts it remembers, with a button that forgets them all.

The tool needs Firefox's leave to run on x.com. Where it is missing, the tool's page says so, and asks for it from a button (see [Updates and new sites](#updates-and-new-sites)).

The extension sends nothing of Twitter anywhere, but for the post's number in the address of the search on Danbooru that you choose: the buttons it clicks are Twitter's own, in Twitter's page, and what it remembers stays in the extension.

It is built and tested against a stand-in of Twitter, made after Twitter's page as it was seen signed in. On Twitter itself, signed in, these are still to be tried:

1. A post you have not liked: one click, then the toast's words, the like, the retweet and the follow on Twitter, and the link pasted somewhere. Then a second click: the like and the retweet are gone, the follow stays.
2. A post whose poster you follow already: the toast says so, and nothing is unfollowed.
3. The three addresses of the link, each pasted into Discord: x.com, fixupx.com and fixvx.com.
4. A post in the timeline, and one that quotes another: the link is the post's own.
5. The bar's buttons stand where they stand with the extension turned off, in the timeline and on a post's own page, and the share button is right before Grok in the one and right before "Share post" on the other. With a picture of the timeline opened, the post in the panel at the right and each reply below it have the button as well, right before "Share post", with every count whole. Where Twitter's buttons stand was measured in pictures, and how its page is built there is inferred.
6. The button under the pointer, pressed or with the focus, and the note, have the colour you chose for Twitter, also once you choose another without loading the page again. That the page shows that colour was seen in a picture, and where it says it is inferred: where the tool does not find it, they are Twitter's blue.
7. "Search on" > "Danbooru" on a picture in the timeline, on one that was retweeted, on a picture opened large, on a reply's picture beside it, and on a picture in a quoted post: each opens the search for its own post, whose number is in the search field on Danbooru. For a quoted post's picture, the note is right as well; the post that quotes it is not. And the item is not there on an avatar.

Danbooru nHanced's share button has Twitter nHanced share a post on Twitter too, by its settings, in the extension's hidden tab: see "Danbooru nHanced".

## Pixiv nHanced

A tool of the extension's own, on [pixiv](https://www.pixiv.net):

- **The preview**: rest the pointer on an artwork's thumbnail (a second, by default), on any page of pixiv that lists artworks, such as the newest of the artists you follow, an artist's page, a search or the ranking, and the artwork is shown over the page.
  - ← and →, or A and D, go from artwork to artwork, as do the arrows and a sideways swipe. ↓ and ↑, or S and W, and the wheel go through an artwork's images, and past the last one on to the next artwork, so that ↓ alone, or S, goes through everything. An artwork of several images has a strip of them at the right: click one to go to it, or the arrows at the strip's ends, which do what ↓ and ↑ do.
  - At the end of a page pixiv goes on to the next one behind the preview, which stays open; at its start, back to the one before.
  - F bookmarks the artwork, or takes the bookmark back; E shares it, as a click on the share button does, once however long it is held, so that the left hand alone goes through the artworks and shares them; T shows its tags; Enter opens its page; Space plays or pauses a ugoira, pixiv's animation. Esc, the close button or a click beside the picture closes the preview, with the artwork you were at in sight on the page behind.
  - Each tag is a link to its search, with its English beside it where pixiv has one, also where your pixiv is in Japanese; the settings turn the English off. The small book after a tag opens its entry in [pixiv's dictionary](https://dic.pixiv.net), which is in Japanese, in a new tab.
  - The bar at its foot says the artwork's place on the page, its title, its artist, R-18 and AI where pixiv does, its size and which of its images is shown, and has buttons for the bookmark, the tags, the artwork's page, its link and the share, and last a gear, which opens the preview's settings, where it is turned off or made to wait longer.
  - The larger original is shown where the window has room for more detail than pixiv's picture of 1200 pixels has, or always, as the settings say.
- **Where you left off**, in the newest of the artists you follow, and in its R-18 one. The artworks you saw on an earlier visit are dimmed, and whole again under the pointer. The first of them has a line before it and the words "You were here yesterday at 21:40", and beside the page's tabs stands how many are new: "12 new since yesterday", "More than 60 new" while you have not come to an old one yet, or "Nothing new since yesterday at 21:40". In the preview, a note says "That was the last new work." as you go past it.
  - An artwork counts as seen once its thumbnail was in the window, or the preview showed it from there, so what you skipped stays new. A visit goes on until you have not looked at the feed for an hour: loading the page again, or coming back after five minutes, dims nothing.
  - It remembers the newest 5,000 artworks, in this browser alone, and nothing in a private window. Two pixiv accounts in containers share what it remembers. The settings turn it off, and forget what you have seen.
- **The share button**, in the preview, and on an artwork's page right after the bookmark's heart. One click copies the artwork's link, bookmarks it (publicly, as pixiv's heart does) and follows the artist, each where it is not done already; a note at the foot of the page, or above the preview's bar, says each step, then what came of it. Where something was not done, the note is dark with a red edge, says which step and why, and stays longer. A second click, on the button shown pressed, takes the bookmark back; the follow stays. The button is shown pressed wherever pixiv says the work is bookmarked, also where you did that by hand.
- **On an artwork's page**, the bookmark is a click on pixiv's own heart, which then shows it, and the follow one on pixiv's own Follow button. Where the heart's click does not get through, and when the bookmark is taken back, the tool asks pixiv itself. pixiv's heart does not hear of that, so it shows what it showed until the page is loaded again; the share button says what pixiv says.
- **In the preview**, the bookmark is a click on pixiv's own heart of the thumbnail, so that the page behind shows it at once. A list has no Follow button, so an artist you do not follow yet is followed on the artwork's page, in the tab that the extension opens in the background and hides (see "Danbooru nHanced", which shares the same way), and the note says each step; you can go on in the preview meanwhile. That works from tabs outside containers and private windows: in one of those the note says that the artist was not followed, and to do it on the artwork's page.
- **The link** is the artwork's page at www.pixiv.net, or at www.phixiv.net, which Discord shows with the artwork. From the second image on, the preview's share and its copy button give the link of the image shown: `www.phixiv.net/artworks/<id>/4`, which Discord shows with the fourth image, or `www.pixiv.net/artworks/<id>#4`, which opens the artwork there. The note says which image it is. On an artwork's own page the button shares the artwork.
- It reads what pixiv says of a work and an artist, not the page's words, so pixiv in Japanese or another language is the same. Signed out, a click copies the link and does nothing else.

Its settings are on the tool's page of the extension's options page, and a change there shows in an open tab of pixiv at once: whether the preview opens and after how long, whether it goes on from page to page, how many artworks are loaded ahead and in which quality, whether its tags are shown in English, whether the feed shows where you left off, the link's address, and whether the artist is followed.

The tool needs Firefox's leave to run on www.pixiv.net. Where it is missing, the tool's page says so, and asks for it from a button (see [Updates and new sites](#updates-and-new-sites)).

The extension sends nothing of pixiv anywhere: the requests it makes are pixiv's own, in pixiv's page. The preview asks pixiv for the artwork it shows, for the five after it, the way you are going (or as many as the settings say), and for two at most the other way, each once while the page is open, and for none that you go past quickly; and, while the pointer rests on a thumbnail, for that artwork, so that it opens with its picture. Where pixiv refuses one of the questions it asks ahead, it asks nothing ahead for a minute.

It is built and tested against a stand-in of pixiv, made after pixiv's page as it was seen signed out and after pixiv's own code for what it shows signed in, which was not seen. On pixiv itself, signed in, these are still to be tried:

1. An artwork you have not bookmarked: one click, then the toast's words, the bookmark and the follow on pixiv, pixiv's own heart filled without loading the page again, and the link pasted somewhere. Then a second click: the bookmark is gone (load the page again to see pixiv's heart empty), the follow stays.
2. An artwork of an artist you follow already: the toast says so, and nothing is unfollowed.
3. The two addresses of the link, each pasted into Discord: www.pixiv.net and www.phixiv.net.
4. pixiv in Japanese, as its own settings choose a language: the button, its steps and the toast work as in English.
5. From Danbooru nHanced's preview, a post whose source is a work on pixiv: the badge's heart (see "Danbooru nHanced"), and the share and its undo.
6. On the newest of the artists you follow: the pointer on a thumbnail, then ↓ through an artwork of several images and on, with the keys, with the mouse's wheel and with a touchpad, where one push is one image.
7. At the last artwork of that page, →: the next page comes behind the preview, which goes on there; ← goes back.
8. F on an artwork: pixiv's own heart on its thumbnail is red once the preview is closed. F again: it is not.
9. The preview's share button, on an artwork of an artist you follow, and of one you do not (from a search or the ranking): the note's words, and the follow on pixiv.
10. A ugoira plays, and Space pauses it.
11. The preview on an artist's page, a search, the ranking, your bookmarks, pixiv's home page and the related works under an artwork.
12. T, with your pixiv in Japanese: the English beside the tags that have one, and none once "Show tags in English" is off, without loading the page again.
13. The book after a tag: pixiv's dictionary opens at that tag. An entry's page was never seen here, as the dictionary is behind a check for bots, and whether a tag has an entry is not known before it is opened.
14. An artwork opens with its picture there, as a rule, and → and ↓ go on without waiting for one.
15. The gear at the end of the preview's bar: the options page opens at the preview's settings, and turning the preview off there counts in pixiv's tab at once.
16. From the fourth image of an artwork, the share and the copy button, at both addresses: each link pasted into Discord, where the one at www.phixiv.net shows the fourth image, and opened, which goes to it. The one at www.pixiv.net also where your bot puts a preview in its place.
17. With the left hand alone: D and A through the artworks, S and W through the images of one, then E, and the link pasted somewhere. E held down for a second or two: shared once, and not taken back.
18. The newest of the artists you follow, whose page was never seen here signed in. The first time, nothing is shown. Scroll some of the way down, and load the page again: still nothing. More than an hour later: the artworks you had in the window are dimmed, and those below are not; the first dimmed one has the line and the words in the gap before and over it, without covering pixiv's own; and the count stands beside the tabs. The same in pixiv's dark theme, and in a narrow window.
19. There, the next page by pixiv's own links, and back: the dimmed ones, the mark and the count are right on each. A first page with nothing old on it says "More than … new", and the count is exact once you have come to the page with the first old one.
20. There, → in the preview from the last new artwork to the first dimmed one: the note "That was the last new work.", once.
21. The R-18 feed: the same, where an artwork you saw on an earlier visit in the one is dimmed in the other too.
22. "Show where I left off" turned off while the feed is open: nothing is dimmed any more, at once; on again: it is back. "Forget what I have seen": as the first time.

Danbooru nHanced's share button has Pixiv nHanced share a work on pixiv too, by its settings, in the extension's hidden tab, and its badge asks Pixiv nHanced whether a work is bookmarked: see "Danbooru nHanced".

## Shoko nHanced

A tool of the extension's own, for my [Shoko](https://shokoanime.com), the server that looks after my anime: on a page about a series, the toolbar's icon says whether Shoko has it, and the popup which episodes. It works on [AniDB](https://anidb.net), [AniList](https://anilist.co), [MyAnimeList](https://myanimelist.net), hanime.tv and hstream.moe, and draws nothing in their pages.

**Setting it up**, on the tool's page of the extension's options page:

1. In Shoko, under Settings, API Keys, make a key.
2. Give Shoko's address (`http://localhost:8111`, or wherever it is, with `https://` too) and that key, and click "Test connection". Firefox asks for leave to run on the five sites, and to reach an address that is not on this machine. The page then says Shoko's version and how many series it has.

**What the icon says** of the tab that is open, in words where the pointer rests on it:

| Badge      | What it means                                                                                                                                           |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ✓, green   | Shoko has the series with all that came out; on an episode's page, that episode                                                                         |
| 2/3, amber | Shoko has two of its three episodes, or not the one the page is of. Where the numbers are longer, as 12 of 24, it says 12, as Firefox cuts the rest off |
| ?, amber   | It may be a series that Shoko has: the popup asks                                                                                                       |
| none       | Shoko does not have it, or the page is about no series                                                                                                  |

An episode that has not come out yet is not missing.

**What the popup says**, over Media Toolkit's block, on such a page alone:

- The series' name, which opens it in Shoko, whether the page's episode is there, and which are: "You have episodes 1 and 2 of 3."
- "Maybe this one?", where a title is close to one that Shoko has but not the same: up to three series, each with "Yes, this one", and "None of these". The answer counts for every episode of the series on that site, and can be taken back there. hanime.tv and hstream.moe name a series by its title alone; the other three by a number, where there is nothing to ask.
- "Not in your Shoko.", but nothing at all where AniList or MyAnimeList say that it is a regular anime, as the tool is for the other kind alone. AniDB's pages can't tell, so it is said there.
- "Look again" asks Shoko at once. By itself the extension asks it as a page about a series is opened, where the last answer is more than 15 minutes old. Where Shoko does not answer, the popup says so, goes by what was known before, and asks again after five minutes.

The options page also says how many series are known and as of when, and forgets all of your answers on a click. Another address, or none, forgets the library.

Shoko is only ever asked what it has: nothing is changed in it. The key goes to Shoko alone, and no site hears anything of it or of what it has. For a page of AniList, AniList's public API is asked once for the series' number on MyAnimeList, without your account. In a private window the icon goes by what is known already, and nothing is asked or kept.

The tool needs Firefox's leave to run on the five sites, and to reach AniList's API. Where one is missing, the tool's page says which, and asks for it from a button (see [Updates and new sites](#updates-and-new-sites)).

It is built and tested against stand-ins of Shoko and of the five sites. It was also tried in Firefox with a real Shoko and a real collection, signed out of the sites: the address and the key, and series that are there, there in part and not there on AniList, MyAnimeList, hanime.tv and hstream.moe, from one series or episode to the next by the sites' own links, and Back. These are still to be tried:

1. AniDB, whose pages were never seen here, as it turns automated browsers away: a series' page and an episode's page, opened by a click within the site.
2. The other sites signed in, as you are.
3. A new episode put into Shoko, then "Look again" on its page.
4. Shoko stopped, then "Look again": the popup says so, with what was known before.
5. Firefox left alone for a few minutes, then a tab that was open all along: its icon still says what it said.

## Set-up

A machine needs [pnpm](https://pnpm.io) and Firefox. The install downloads the Node that `package.json` names.

```bash
pnpm install
```

## Commands

Every command is a script in `package.json`, run as `pnpm run <script>`.

| Task                                                                                   | Command                   |
| -------------------------------------------------------------------------------------- | ------------------------- |
| Development: a Firefox of its own with the extension loaded, updated as files change   | `pnpm run dev`            |
| Build the extension into `.output/firefox-mv3`                                         | `pnpm run build`          |
| Pack the build, and its sources, into zip files in `.output`                           | `pnpm run zip`            |
| Have Mozilla sign the build (a release does it; needs the credentials, see "Releases") | `pnpm run sign`           |
| Take the version's signed build from Mozilla where it has one (a release does it)      | `pnpm run release:pickup` |
| Name the signed build and write the update manifest of a release                       | `pnpm run release:files`  |
| Lint and check the formatting (Oxlint, Oxfmt)                                          | `pnpm run lint`           |
| Format, and apply the safe fixes                                                       | `pnpm run fmt`            |
| TypeScript types                                                                       | `pnpm run typecheck`      |
| Unit tests (`pnpm run test:watch` keeps them running)                                  | `pnpm run test`           |
| Build, then the browser tests in a headless Firefox                                    | `pnpm run test:e2e`       |
| Lint the built extension as Mozilla's add-on site does (web-ext; see below)            | `pnpm run lint:ext`       |
| Lint, types and unit tests                                                             | `pnpm run check`          |
| All of the above                                                                       | `pnpm run test:all`       |
| Build, then take pictures of the pages in the states worth looking at (see below)      | `pnpm run shots`          |

## Trying it in Firefox

- `pnpm run dev` opens a separate Firefox with an empty profile and the extension in it. An edit reaches an open page of the extension without a reload.
- In your own Firefox: `pnpm run build`, then open `about:debugging`, choose "This Firefox" and "Load Temporary Add-on…", and pick `.output/firefox-mv3/manifest.json`. A temporary add-on is gone when Firefox restarts. A release Firefox keeps only add-ons that Mozilla signed, which is what a release has (see "Releases").

## Pictures of the pages

`pnpm run shots` builds the extension and takes pictures of its pages in the states worth looking at before a change to how they look is merged: Media Toolkit's popup and page of the options page (not connected, connected, a sending under way and what came of one, the kept answers, a check under way, a sending that did not finish), Danbooru nHanced's page as it is, with some of its groups folded and searched (rows found, saved searches found in a folded group, nothing found), EH nHanced's page as it is, with its lists searched, and with LANraragi connected and not answering, its marks in every view of the site's list, Twitter nHanced's page, Shoko nHanced's block of the popup over a page of each kind and its page with Shoko connected and not answering, the options page's sidebar open over a narrow window and folded in a wide one, and the tools' parts on the sites' pages, Danbooru's menu of saved searches with what is new in them, its preview with a source shared, and with a source on Twitter seen there and not, and a share on Twitter and on pixiv that went through and one that fell short, among them, and Twitter nHanced's page with the posts it remembers and its question before it forgets them. It brings each state about in a Firefox of its own against the browser tests' stand-ins, and writes the pictures into `.output/shots`, one file for each state and width. `pnpm run shots -- preview` takes only the states a word names (a tool, a state, a page, or a pattern of their ids such as `'*.preview*'`); `pnpm run shots -- --list` lists them. It asserts nothing, and is no part of `pnpm run test:all`.

## web-ext's lint

`pnpm run lint:ext` lints the built extension with web-ext, as Mozilla's add-on site does when it signs one that its owner hands out (`--self-hosted`). It fails on any error, and on any warning that is not on the list of known ones in `scripts/lint-ext/known-warnings.ts`, each of which says whose code it is and why it is there. It prints the known warnings it let through, one line each.

There is no known warning today. Up to 0.2.1 there was one, found twice in the chunk of code the pages share: `UNSAFE_VAR_ASSIGNMENT`, "Unsafe assignment to innerHTML", in React DOM's own code (`setProp` and `setPropOnCustomElement` in `react-dom/cjs/react-dom-client.production.js`), where a component's `dangerouslySetInnerHTML` is written into its element. The extension writes no HTML from a string, so `patches/react-dom.patch`, which pnpm applies as it installs React DOM (`patchedDependencies` of `pnpm-workspace.yaml`), has React DOM throw there instead, and the build holds no assignment to innerHTML. The sources sent to Mozilla with a build carry the patch, so the build made from them is the same.

## Continuous integration

`.github/workflows/ci.yml` runs on every pull request: lint, types, unit tests, the build, the browser tests in Firefox and web-ext's lint. When a pull request is merged, the same runs on `main`, and the build that passed is kept as an artifact of that run, named after its version and commit. The artifact is the extension's folder: unpacked, Firefox loads it as above.

## Releases

A release is a tag `vX.Y.Z` and a GitHub Release with the extension attached. The release is a draft until its files are attached, and is published then: an installed extension is never offered a release without them. The tag `latest` moves with every release that is published as the newest, and is always where GitHub's latest release is.

| File of a release                     | What it is                                                                |
| ------------------------------------- | ------------------------------------------------------------------------- |
| `nicentras-toolkit-X.Y.Z.xpi`         | The build, signed by Mozilla: the one a release Firefox installs for good |
| `updates.json`                        | The update manifest: what an installed extension asks to find a newer one |
| `nicentras-toolkit-X.Y.Z-firefox.zip` | The build as it was sent to be signed                                     |
| `nicentras-toolkit-X.Y.Z-sources.zip` | The sources it was built from, as Mozilla was sent them                   |

**Installing it.** The extension is in no store. Download the `.xpi` of the newest release, open "Add-ons and themes" in Firefox (`about:addons`), and choose "Install Add-on From File…" from the cog's menu. That is done once: from then on Firefox asks about once a day whether there is a newer release and installs it by itself ("Check for Updates" in the same menu asks at once). It asks GitHub for the newest release's `updates.json`, which only answers while the repository's releases can be read by anyone.

**Signing.** Mozilla signs the build as an add-on that its owner hands out ("unlisted"): it is validated by a machine, shown in no store, and may be reviewed by hand later. The release's run sends it with the credentials of the owner's account there, which are the repository's Actions secrets `AMO_JWT_ISSUER` and `AMO_JWT_SECRET` (made at <https://addons.mozilla.org/developers/addon/api/key/>).

Mozilla signs a version once, so the run first asks Mozilla's add-on site, with the same key, whether it has the version already: where it has it signed, the run takes that signed build instead of sending the version again. Mozilla signs within a minute or two as a rule, but a version it reviews by hand may wait a day or longer. The run waits 25 minutes for it, then fails, and the release stays a draft. Once the version's page on the add-on site says "Approved" (Mozilla also sends an e-mail when it is signed), start the run again with "Re-run failed jobs" (not "Re-run all jobs"), within 30 days: it takes the signed build from Mozilla, attaches it all and publishes the release. A version that Mozilla refused is not signed: release the next one, with what it refused put right.

The version and `CHANGELOG.md` are never edited by hand. `.github/workflows/release-please.yml` works both out from the commits on `main`: after every merge it updates one open pull request, `chore(main): release X.Y.Z`, and merging that one makes the release. A `fix` bumps the patch version, a `feat` the minor and a breaking change the major; any other change waits for the next of those. The version went to 1.0 once the user scripts were brought over.

### Updates and new sites

Firefox lets the extension into its tools' sites without a question as you first install it. Where an update brings a new site, it neither does nor asks. The tool is there, but it runs in a page of that site only once you click the toolbar's button over it, and in that page alone; Firefox shows a dot at the button over such a page.

That is put right with one click, which has Firefox ask for all the sites of the tool: "Allow its sites" in the popup, over a page of the site, or the button at the top of the tool's page of the options page. "Test connection" of Shoko nHanced asks for them too. Pages that are open already need a reload then. You can take a site away again in `about:addons`, under the extension's permissions.

## Firefox for an agent

`.mcp.json` gives Claude Code Mozilla's [Firefox MCP server](https://github.com/mozilla/firefox-mcp), one of the project's dependencies, which starting it installs where they are missing. It starts a headless Firefox with an empty profile, never your own, and can install the built extension there, open its pages, click, read the console and take screenshots.
