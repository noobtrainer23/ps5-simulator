# Gamesimu PS5 interface snapshot

Captured: 2026-12-11
Starting URL: https://gamesimu.com/

## Scope

This archive contains the public PS5 Game Launcher page and same-origin static files discovered from its HTML, CSS, and JavaScript module/resource references. It includes settings styles and application modules plus linked images, fonts, audio, and other static assets that could be retrieved. `index.html` is a local-view copy with same-origin entry-page asset references redirected to the included files.

The page is a client-side interface with animated backgrounds, views, menus, overlays, and settings. The source assets are preserved for inspection and local serving.

## Run the interface

1. Extract the ZIP file.
2. Double-click `Start-Gamesimu.bat`.
3. Keep the console window open while using the interface. It opens the page at `http://127.0.0.1:4173/`. Press Ctrl+C in the console window to stop it.

The launcher requires Node.js. Double-clicking `index.html` directly will display the page but browser security prevents its JavaScript modules from starting, so the buttons and controls will not work.

To create a Windows desktop shortcut with the included PS5-style icon, run Create-GamesimuShortcut.ps1. The same script accepts a public HTTPS URL after deployment to make a website shortcut. The browser install icon is also configured through manifest.webmanifest.

## Limitations

- This is a static snapshot of the public launcher UI, not a complete server-side copy of Gamesimu.
- API endpoints, user/account data, live catalog/content, and features requiring Gamesimu services may not work locally. No authentication, access controls, or CAPTCHA were bypassed.
- Third-party analytics/beacon resources were not mirrored. Cross-origin resources and runtime service calls remain outside this archive.
- Each game entry is matched to its public artwork using the game ID and the exact filenames in `browser-catalog.json`. Included art covers the home tile, large hero background, logo, and capsule/banner variants wherever listed. The browser bridge provides local settings and interface behavior. Actions requiring the desktop app or Windows system integrations (such as launching installed games or changing hardware settings) are not available in this browser snapshot.
- Assets were collected by following static references in HTML, CSS, and JavaScript; generated URLs and dynamically selected remote content may not be included.

## Retrieval report

Retrieved 111 same-origin files, including the browser defaults and public game catalog JSON required for browser startup. Two resources referenced by assets returned HTTP 404: `/class-0.png` and `/preset-9.png`.


## Game artwork retrieval

Requested 50 catalog-matched public art files; downloaded 50.

## Expanded game catalog

Added 24 popular PS5 titles using their public Steam library artwork and metadata. New entries are visual catalog cards; the local browser snapshot cannot launch desktop games. The small PS5 platform badge is included for all catalog entries marked as PS5.


## Classic and evergreen games

Packaged artwork includes classic games such as Grand Theft Auto IV, Skyrim, Fallout 4, Portal 2, Left 4 Dead 2, Half-Life 2, Max Payne 3, Red Dead Redemption, and Metal Gear Solid V. These artwork files are not preloaded into the new empty library. The PlayStation Store logo is from Wikimedia Commons: https://commons.wikimedia.org/wiki/File:PlayStation_Store.svg.

Classic game entries that could not be added:
- 2623190 (the-elder-scrolls-iv-oblivion-remastered): Response status code does not indicate success: 404 (Not Found).


## Live PlayStation Store data

The standalone PlayStation Store view fetches current PS5 full games, regional prices, deals, and PlayStation artwork from the public PlayStation Store catalog. It excludes add-ons and bundles from the game list. Selecting a product opens a local confirmation with the displayed price; confirming adds that title to the current local profile's Home row, immediately to the left of Game Library. Purchased games stay out of the Game Library catalog and are ordered by purchase time, with newer purchases extending the row to the left. This is a purchase simulation only: no payment or PSN purchase occurs.

Selecting Install on a purchased title runs a visual-only progress animation. Nothing is downloaded, written, reserved, or removed on the computer. The shown game size and progress speed are simulated. Welcome Hub includes the live Store and deals widgets alongside the library and recent games, and the Store also has its own Home tile. To reduce browser load, the Store displays at most 12 games per page, replaces the current page when navigating, and loads nearby artwork only. Latest games are ordered by release date, newest first; deals are ordered by largest discount first. Catalog requests are coalesced and repeated checkout clicks are prevented. Store data is cached for five minutes and the interface reports when only a cached response is available. Sony can change this public web endpoint, in which case the interface shows a connection message instead of inventing prices.

The Store's **All games** tab includes a bundled PS5 Store catalog snapshot containing 10,639 product listings (game editions and bundles can appear separately), sorted alphabetically and shown 12 at a time. The snapshot is dated 2026-12-08 and comes from the public [Ephellon/game-store-catalog](https://github.com/Ephellon/game-store-catalog) dataset; it may contain titles that have since been delisted or changed. The app merges in current products from the public PlayStation feed and uses live regional prices where available. Snapshot items are labeled as catalog entries and can be added to Home as local interface demos; no payment is taken and no PSN purchase occurs. The title rows are product records, not a promise that every listing remains available in every country.

Focusing a Store game shows its artwork, logo where available, title, and product details in a featured background panel. The local catalog reuses bundled hero art for games with matching artwork and official Store key art for the remaining listings.

On the main Games interface, each bundled title uses its own game-ID-matched hero and logo files. Store titles added to Home request that exact product's public PlayStation BACKGROUND or SIXTEEN_BY_NINE_BANNER and LOGO; if the product has no banner, the interface keeps that same game's own artwork instead of borrowing another title's background.

After a simulated install finishes, the Hub shows a **Play** button. Selecting it explains that this browser snapshot cannot launch the actual PlayStation game; no game files were downloaded.

The Control Center includes **Open File**. It opens a browser file picker and previews selected images, video, audio, PDFs, and text/code files in the interface. Text previews are limited to 20 MB. Other file types can be downloaded from the viewer. Browser security only grants access to files the user selects; the app does not scan folders or save a copy.

The local library starts with Grand Theft Auto V, Minecraft and Red Dead Redemption on every profile. Other games are added only by local Store checkout. Store acquisitions remain profile-specific and can be removed and added again.

## Built-in Grand Theft Auto V

The Home row and Game Library include **Grand Theft Auto V**. Its cover, logo and hero background are local files in `assets/library/browser-grand-theft-auto-v/`. **Play** plays the shared PS5 launch animation (the game's art ripples in from the button with its logo and **Starting…**), then opens FivePlay's game page directly in Sandbox mode in a full-screen frame, without the FivePlay launcher. It starts with FivePlay's low-memory, low-data profile (1280x720, 30 FPS, no shadows or long-distance streaming) so weak machines get a stable picture instead of a lost graphics device. On a local server the game loads through the built-in mirror at `http://fiveplay.localhost:<port>/game.html?mode=sandbox`; the page plays Rockstar's intro video first, then its loading screen. The mirror keeps FivePlay's COOP/COEP headers so the game data loader can run cross-origin isolated, hides FivePlay's top toolbar and loading logo, and strips its ad scripts. In its place the site draws the classic wide **Grand Theft Auto V** logo over the bottom-left loading-screen mark: on the local mirror until the page says its loading screen is done, and on the static site for 25 seconds after the frame loads (a static site cannot hear that message). The host page also sends COOP/COEP and delegates `cross-origin-isolated` to the game frame. The **PS** button at the top right opens the PS5 quick menu, and **Close Game** returns to Home.

This game needs an internet connection and a current Chrome or Edge with graphics acceleration. It is a third-party browser port: the first play downloads its game files from FivePlay, and the game itself is not stored in this project.

## Built-in Minecraft

The Home row and Game Library also include **Minecraft** as the second built-in browser game. Its cover and hero background are local files in `assets/library/browser-minecraft/`. **Play** plays the same PS5 launch animation, then opens **Eaglercraft Bedrock**, the Bedrock edition entry on `https://eaglercraft.com/play`, in a full-screen frame. That site refuses framing, so the project keeps the same Bedrock client page in `simulations/minecraft-bedrock/` (from the client's GitHub Pages copy) and loads it from this site. The frame is same-origin, so it shares this site's cross-origin isolation and browser cache. The client downloads its package (about 143 MB) from its own package host on the first start (the update shows the progress), keeps it in the browser cache, then opens the game's own menus.

Controller: the Bedrock client has no gamepad code of its own, so the host translates the controller for it. A round on-screen pointer shows only in the game's menus (title, inventory, crafting, settings and other screens where the mouse is free): both sticks move it and Cross, L2 or R2 click it. In a world the round pointer is hidden: the left stick walks (WASD), the right stick looks around once the mouse is captured, Cross jumps, Square opens the inventory, Circle and Start open the menu, D-pad left and right change the selected hotbar item (one wheel step per press), L3 sneaks, R3 sprints, L2 uses or places and R2 attacks or mines. The client reports the world state through `window.cronusWorld` in `cronusCursor`, so the host knows when the mouse belongs to a menu and when to the world. In menus no letter, space or arrow keys are sent (only Escape), so a text box such as the search box does not receive "wasd" while the pointer moves. Click the game area once first: the browser only lets the mouse be captured after a real click, and only then does the right stick turn the view. The game also needs an internet connection.

## Built-in Red Dead Redemption

The Home row and Game Library also include **Red Dead Redemption** as a third built-in browser game. Its cover, logo and hero background are local files in `assets/library/browser-red-dead-redemption/`. **Play** plays the same PS5 launch animation, then opens PlayTab's browser emulator for the first Red Dead Redemption from `https://bigpicture.playtab.fun/playing/red-dead-redemption`. On a local server the game loads through the same-port mirror at `http://rdr.localhost:<port>/X_RDR/`: the mirror removes the frame-blocking headers, keeps cross-origin isolation, hides PlayTab's server picker and cloud-save scripts, and starts the game as soon as its data is ready, so no extra click is needed. PlayTab's own start page, download texts, boot steps, performance line and button hints are hidden; the PS5 launch screen stays up instead and shows the progress in percent until the first game frames run, then the game appears directly. The page's own service worker keeps the disc chunks in the browser's cache (`navigator.storage.persist()` is requested), so later launches read the kept data instead of downloading it again. The default download mode is on demand (`download: demand`), so the whole disc is not fetched at once on a slow connection. To open faster, the mirror lowers the page's launch wait from 48 to 1 chunk (`START_CHUNKS = 1`, about 32 MB; the rest is fetched on demand and in the game's read order while the game boots), holds the chunk prefetch back until the game is started so it does not slow the engine file and the first chunks, and keeps six parallel chunk downloads. The game starts at 2x resolution (1440p) for readable text by default; the page's own frame-rate check drops it to 720p when the machine cannot hold it, and the game menu's Resolution row changes it by hand. The game menu's Resolution row offers **720p** (lightest on weak machines) and **1440p** (default, sharper text); a resolution change needs the page's Restart button, which appears after changing it.

This game needs an internet connection, a current Chrome or Edge with WebGPU, and cross-origin isolation. The first launch downloads a large part of the game data (several GB in 32 MB chunks) before the game can start; the data then stays in the browser cache. The game itself is not stored in this project.

## Website deployment preparation

The included render.yaml defines a Render Node web service. The server reads the host-provided PORT, binds publicly when HOST=0.0.0.0, and does not try to open a browser on the host. After connecting the project folder to a Git repository and creating a Render Blueprint from render.yaml, Render will provide the public HTTPS URL. The application has no sign-in or cloud account backend: profiles and simulated purchases stay in each visitor's own browser storage and are not shared between devices. File previews stay in the visitor's browser.

## Built-in Grand Theft Auto VI (fan demo)

The Game Library also includes **Grand Theft Auto VI** with official GTA VI cover art, hero background and logo in `assets/library/browser-grand-theft-auto-vi/`. It is marked **Under maintenance**: **Play** shows an "Under maintenance" message ("Grand Theft Auto VI is currently under maintenance. Please try again later.") and does not start anything. The bundled fan-made demo (`simulations/grand-theft-auto-vi/`, a production build of the MIT-licensed [depixeled-chris/gta7](https://github.com/depixeled-chris/gta7)) stays in the repository for later; it is not Rockstar's game. Controls when the demo is opened directly: WASD / arrows to drive, Space for the handbrake, F to enter or leave a car, Shift to sprint, R to reset the car, Esc to pause.

## Published static site (GitHub Pages)

`https://noobtrainer23.github.io/ps5-simulator/` serves this folder as plain static files. `coi-serviceworker.js` adds COOP/COEP headers to the site's own responses so the page is cross-origin isolated; GTA V (FivePlay) can then use SharedArrayBuffer inside the game frame. In this static copy:

- GTA V runs inside the page frame.
- GTA VI shows an "Under maintenance" message and does not launch.
- Minecraft runs Eaglercraft Bedrock from `simulations/minecraft-bedrock/` inside the page frame, same-origin, so the controller translation works there too. Its first start downloads about 143 MB.
- Red Dead Redemption's PlayTab page refuses framing (`frame-ancestors 'self'`), and static hosting cannot proxy it, so Play offers to open it in a new tab. The Node server (`server.mjs`) still mirrors it for the full in-frame LAN experience.
- Store prices and listings come from the cached snapshots in `data/psstore/` instead of the live PlayStation endpoint.