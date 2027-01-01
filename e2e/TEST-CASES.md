# ForestWork regression case list

The full list of automated tests, with the devices each runs on, is generated in [`TEST-LIST.md`](TEST-LIST.md). The rows
here hold the source, how to check, the manual cases, the `fixme` findings and notes; an automated test needs no row.

Every automated test title starts with its case ID (`HOME-02 ...`), so a row maps to a test with
`pnpm e2e -g "HOME-02"`. Status is `automated (<spec>)`, `manual (<reason>)` or `fixme (finding)`.
Source is the PR slug (or `W`/`WL` number) from the PR notes, and/or the closed issue number.

Projects: `desktop` (Chromium 1280x800) and `phone` (Pixel 7, touch). Rows marked "phone" run only in the phone
project; HTTP-only specs (`seo-api`, `a11y-axe`, `discord-embeds`) run only in desktop.

## Global header, footer, fonts

| ID | Behaviour | How to check | Source | Status |
|---|---|---|---|---|
| HDR-01 | Header is one 64px row at 1280 and nav items do not overlap | header box height, nav item x positions | v5.12 fix-home-header, #308 | automated (home.spec.ts) |
| HDR-02 | Header stays one 64px row at 1024 and still shows Plazma Burst 2 | resize to 1024 | v5.12 fix-home-header | automated (home.spec.ts) |
| HDR-03 | Drop-down menus list rules, how-to (no 玩家數據 item since WL35), both Gartic pages and SMP | hover each trigger | v5.0 card-exchange-link, v5.5 header-mahjong-links, WL35 #447 | automated (home.spec.ts) |
| HDR-04 | CTF and how-to header links open in the same tab | `target` attribute | #160, #161 | automated (home.spec.ts) |
| HDR-05 | Light mode shows only the black logo and wordmark | visible header images | v5.7 brand-text-logos, W44, #196 | automated (home.spec.ts) |
| HDR-06 | Dark mode shows only the white logo and wordmark | visible header images | v5.7 brand-text-logos, W44 | automated (home.spec.ts) |
| HDR-07 | Body and headings use Open Sans | computed font-family | WL1-B2 | automated (home.spec.ts) |
| HDR-08 | Footer Discord link goes to the server in a new tab; brand and giveaway links exist | footer attributes | W10, #162 | automated (home.spec.ts) |
| HDR-09 | Phone: menu button is named 開啟選單 / 關閉選單 and tracks aria-expanded | click open and close | WL15, #265 | automated (home.spec.ts) |
| HDR-10 | Phone: Discord 登入 sits under 加入Discord at the same width; join link goes to the server | bounding boxes, href | WL7, W10, #233 | automated (home.spec.ts) |
| HDR-11 | Phone 375: header keeps the emblem, drops the wordmark, hides the header login button, no overflow | visible images, overflow | W44, WL7 | automated (home.spec.ts) |
| HDR-12 | Logged-in account menu shows the join-Discord item and the logout action | sign in, open the account menu | W10, W25 | manual (needs a Discord login) |
| HDR-13 | Primary colours match the Forest Emerald / Amber Gold table in light and dark | compare computed colours with the brand table | WL1-B3 | manual (token table has to be read from the brand guide) |
| HDR-14 | Logo rendered heights match the brand-guide minimum sizes | measure header and hero logos | WL1-B8 | manual (visual brand rule) |
| HDR-15 | Clicking Discord 登入 starts OAuth and returns to the same page | real Discord login | v5.7 discord-login | manual (OAuth login) |

## Home

| ID | Behaviour | How to check | Source | Status |
|---|---|---|---|---|
| HOME-01 | Title is 林間小鎮 · ForestWork; section headings are Chinese first with exact text | title and heading text | v5.5 header-and-home-cards, v5.12 fix-site-consistency-home | automated (home.spec.ts) |
| HOME-02 | Cards lead to every game page and to a tournament record | link hrefs in main | #308 | automated (home.spec.ts) |
| HOME-03 | No requests to api.iconify.design and no console errors on load | request and console listeners | W42, #194 | automated (home.spec.ts) |
| HOME-04 | Server HTML has exactly one Discord embed block with a banner (type 12) | GET html | v5.5 discord-link-preview | automated (home.spec.ts) |
| HOME-05 | Phone: no sideways scroll | scrollWidth vs clientWidth | v5.8 WL1-B11 | automated (home.spec.ts) |
| HOME-06 | No stray quote character in the home markup | read the page | v5.5 fix-extra-quote | manual (visual) |
| HOME-07 | Live-dot background equals the primary token | compare computed colour with `--ui-primary` | v5.12 fix-site-consistency-home | manual (token lookup) |
| HOME-08 | No Simplified Chinese strings in rendered text on home and game pages | text scan with a dictionary | v5.8 WL1-B9, #164 | manual (needs a script-detection dictionary) |
| HOME-09 | Home content never paints during an Activity launch | per-frame visibility recorder | v5.14.1 activity-launch-flash | manual (frame-timing, see ACT-03 for the one-document part) |

## Mahjong Soul (list, tournament, rules)

| ID | Behaviour | How to check | Source | Status |
|---|---|---|---|---|
| MJ-01 | List page: title, heading, three status tabs and tournament cards | tab roles, links | v5.10 WL2e-tournament-list | automated (mahjong.spec.ts) |
| MJ-02 | Past search filters by name (7月) and a nonsense query shows no cards | type in the search box | v5.5 tournament-search, WL2e | automated (mahjong.spec.ts) |
| MJ-03 | Past page 2 shows different tournaments | click Page 2 | WL2e | automated (mahjong.spec.ts) |
| MJ-04 | Phone: list does not scroll sideways | overflow check at 375 | v5.5 mobile-tables | automated (mahjong.spec.ts) |
| MJ-05 | Rules and how-to pages render; the PDF is served as PDF | h1, PDF content-type | v5.5 header-mahjong-links, lucide-icons | automated (mahjong.spec.ts) |
| MJ-06 | Tournament page: title suffix, h1, breadcrumb, rules link, three tabs | roles and text | v5.10 WL2d-tournament-layout | automated (mahjong.spec.ts) |
| MJ-07 | Info tab markdown lists have disc bullets with 24px indent | computed list-style | W6, #158 | automated (mahjong.spec.ts) |
| MJ-08 | Result tab: standings table, matches heading, replay links | table rows, link prefix | v5.10 WL2g1 | automated (mahjong.spec.ts) |
| MJ-09 | Stats tab: three podium radars drawn and Traditional Chinese column headers | canvas width, headers | v5.12 fix-mahjong-stats-charts, W12, #164, #307 | automated (mahjong.spec.ts) |
| MJ-10 | Playstyle sub-tab headers (和牌率); no hyphen placeholders in cells | switch sub-tab, read cells | W12, #307 | automated (mahjong.spec.ts) |
| MJ-11 | Dark mode page background is #0D1117 | computed background | WL1-B4a | automated (mahjong.spec.ts) |
| MJ-12 | Server HTML: one Discord embed and no unresolved component tags | GET html, regex | v5.7 tournament-discord-card, v5.5 component-refactor, WL2a | automated (mahjong.spec.ts) |
| MJ-13 | Phone: tab labels show in full, no sideways scroll | scrollWidth of tabs | W3, #155 | automated (mahjong.spec.ts) |
| MJ-14 | No visible text under 12px on list, tournament and profile Mahjong-tab pages | font-size scan | WL1-B6a | automated (mahjong.spec.ts) |
| MJ-15 | Running cup: Top Performers shows an explanatory message, finished cup does not | open a running cup | W11, #163 | manual (needs a running tournament; data-dependent) |
| MJ-16 | Invitational and relay: phase toggle, `?phase=A` / `F` change counts, `?phase=../x` gives 400 | open an invitational and a relay tournament | v5.13 feat-mahjong-phase-stats | manual (needs known invitational and relay ids) |
| MJ-17 | Event cups (鬼門盃, 役滿盃, 數番盃) show info only with no tab bar | open an event cup | v5.5 mahjong-event-pages | manual (needs a known event id) |
| MJ-18 | Relay Teams tab: all teams listed; empty state shows a 48x48 icon | open a relay tournament; route-mock empty teams | v5.5 mahjong-event-pages, W2, #154 | manual (needs a relay id and a route mock) |
| MJ-19 | Podium of a relay shows 尚無選手打滿 8 場 | open a relay tournament | v5.10 WL2c | manual (needs a relay id) |
| MJ-20 | Result tab of multi-phase tournaments lists the phases | open a multi-phase tournament | v5.10 WL2g1 | manual (needs a known multi-phase id) |
| MJ-21 | VODs tab shows 尚未有影音記錄 | open a tournament | v5.10 WL2b | manual (the tab is not present on current pages) |
| MJ-22 | Light: panel white, tab bar slate-100; dark: panel #0d1117, tab bar #161b22; active tab equals primary | computed colours | v5.10 fix-tournament-colours, #310 | manual (token comparison) |
| MJ-23 | Dark mode has no off-palette opaque surfaces on game pages | heavy scan | WL1-B4b | manual (heavy scan) |
| MJ-24 | Every text node meets 4.5:1 on tournament Info, Result, Player Stats | axe color-contrast (light only; dark not covered) | v5.12 fix-contrast-muted-medals, #306 | covered (A11Y-14, a11y-axe.spec.ts) |
| MJ-25 | Game description paragraphs are 14px at 1280 and 375 | computed font-size | WL1-B7 | manual (selector unstable) |
| MJ-26 | Linked-player state (personal record) after login | log in with a linked account | v5.7 sanma-personal-record | manual (needs login) |

## Mahjong sanma stats (profile Mahjong tab)

| ID | Behaviour | How to check | Source | Status |
|---|---|---|---|---|
| SAN-01 | Profile Mahjong tab: achievements first, sections, charts, ladder tile; ends with Major Hands (@smoke, replaces the page test) | headings, canvas count | v5.7 sanma-player-stats, mahjong-mr-ladder, W17, WL5, WL35 #447 | automated (mahjong.spec.ts) |
| SAN-02 | Month inputs and filter checkboxes have labels; range buttons present (player picker is gone) | getByLabel | v5.12 fix-stats-keyboard-labels, #309, WL35 | automated (mahjong.spec.ts) |
| SAN-03 | Opponents are links to their profile; keyboard Enter opens it on the Mahjong tab | focus and Enter | #309, WL35 | automated (mahjong.spec.ts) |
| SAN-04 | Phone 375: no sideways scroll on the profile Mahjong tab | overflow check | v5.8 WL1-B10, #309 | automated (mahjong.spec.ts) |
| SAN-05 | Player endpoint returns placements and radar | GET JSON shape | v5.7 sanma-player-stats | automated (mahjong.spec.ts) |
| SAN-06 | Ladder values for 2024 and 2026 (1022分, 1181分, 未定級) | open a player with those ranges | v5.7 mahjong-mr-ladder | manual (live data values, not stable) |
| SAN-07 | Player Poal shows 1 項榮譽 achievements card | open that player | v5.11 WL5-sanma-achievements | manual (behaviour changed; old assertion dropped) |
| SAN-08 | Chart text at least 12px; radar labels fit at 375 | canvas text | WL1-F1 | manual (canvas text is not in the DOM) |
| SAN-09 | Focus ring is visible on opponent links | keyboard Tab, look | #309 | manual (visual) |

## Mahjong player links and retired sanma page (WL35, #447)

| ID | Behaviour | How to check | Source | Status |
|---|---|---|---|---|
| MPL-01 | `/games/mahjongsoul/players/sanma?player=<account id>` is a 301 to the member's profile Mahjong tab | GET, no redirect | WL35 #447 | automated (mahjong-profile-links.spec.ts) |
| MPL-02 | Missing, unknown, non-numeric, empty, over-32-bit or unlinked `?player=` is a 302 to the Mahjong home page | GET, no redirect | WL35 #447 | automated (mahjong-profile-links.spec.ts) |
| MPL-03 | An old link in a browser lands on the profile with the Mahjong tab selected | goto, aria-selected | WL35 #447 | automated (mahjong-profile-links.spec.ts) |
| MPL-04 | An old link without a player lands on the Mahjong home page | goto | WL35 #447 | automated (mahjong-profile-links.spec.ts) |
| MPL-05 | Header Mahjong dropdown has no 玩家數據 item; nothing links to `players/sanma` | hover, link count | WL35 #447 | automated (mahjong-profile-links.spec.ts, desktop) |
| MPL-06 | `/profiles/<id>?tab=mahjong` opens the Mahjong tab with the stats sections and no 三麻數據 button | aria-selected, headings | WL35 #447 | automated (mahjong-profile-links.spec.ts) |
| MPL-07 | `?tab=bogus` and no tab open the Overview | aria-selected | WL35 #447 | automated (mahjong-profile-links.spec.ts) |
| MPL-09 | Standings: linked names are links to `/profiles/<id>?tab=mahjong`, unlinked names plain text | href, link count | WL35 #447 | automated (mahjong-profile-links.spec.ts) |
| MPL-10 | Match cards link linked players the same way | href | WL35 #447 | automated (mahjong-profile-links.spec.ts) |
| MPL-11 | Player Stats table links linked players only | href | WL35 #447 | automated (mahjong-profile-links.spec.ts) |
| MPL-12 | Clicking a linked name lands on that profile's Mahjong tab | click, URL, aria-selected | WL35 #447 | automated (mahjong-profile-links.spec.ts) |
| MPL-13 | Stats and playstyle APIs return `discordId` as a string or null | GET JSON | WL35 #447 | automated (mahjong-profile-links.spec.ts) |
| MPL-14 | Player sanma API opponents carry `discordId` string or null | GET JSON | WL35 #447 | automated (mahjong-profile-links.spec.ts) |
| MPL-15 | Only a linked account is a 301; unknown, unlinked, non-numeric, empty, and over-32-bit accounts are 302 (no long cache) | GET, no redirect, table of ids | WL35 leftovers | automated (mahjong-profile-links.spec.ts) |
| PTU-01 | Clicking the Mahjong tab sets `?tab=mahjong` with no new history entry; Overview removes it; Back leaves the profile | URL, history.length, goBack | WL35 leftovers | automated (profile-mahjong-tab-url.spec.ts) |
| PTU-02 | Other query params survive tab changes | URL params | WL35 leftovers | automated (profile-mahjong-tab-url.spec.ts) |
| PTU-03 | Direct load of `?tab=mahjong` selects the Mahjong tab | aria-selected | WL35 leftovers | automated (profile-mahjong-tab-url.spec.ts) |
| PTU-04 | In-app back/forward between the two URLs selects the matching tab | goBack, goForward, aria-selected | WL35 leftovers | automated (profile-mahjong-tab-url.spec.ts) |
| PTU-05 | Full-page back/forward restores the tab of that URL | goBack, goForward | WL35 leftovers | automated (profile-mahjong-tab-url.spec.ts) |
| PTU-06 | `?tab=mahjong` on a member without Mahjong stays on Overview | tab count | WL35 leftovers | automated (profile-mahjong-tab-url.spec.ts) |
| PTU-07 | Owner: load and reload on `?tab=keys` open My keys (selected, keys panel visible) once `/api/auth/me` answers | aria-selected, keys text, URL | WL35 leftovers | automated (profile-mahjong-tab-url.spec.ts) |
| PTU-08 | Another signed-in user: `?tab=keys` stays on Overview, no keys tab or keys | aria-selected, tab count | WL35 leftovers | automated (profile-mahjong-tab-url.spec.ts) |
| MFR-01 | Teams view: Tab to a linked name: solid inward outline, inside every clipping ancestor, nothing moves | computed style, geometry | WL35 leftovers | automated (mahjong-focus-ring.spec.ts) |
| MFR-02 | Match card: same ring checks | computed style, geometry | WL35 leftovers | automated (mahjong-focus-ring.spec.ts) |
| LAY-01 | Edit button appearing after auth moves nothing below it | rect before/after, 1px | #426, WL35 | automated (profile-layout-polish.spec.ts) |
| LAY-02 | Bond-bubble tail centred on the avatar at 375 and 1280 | rect centres, 1px | #426, WL35 | automated (profile-layout-polish.spec.ts) |
| LAY-03 | 128-character bubble stays inside the banner at 640, 672, 700 | rect top | #426, WL35 | automated (profile-layout-polish.spec.ts); FAILS at 640 (8.7px, app bug reported) |
| LAY-04 | Default intro text is exact and its last clause never breaks at 320-640 | client rects | #426, WL35 | automated (profile-layout-polish.spec.ts) |
| LAY-05 | Signed-in dropdown makes no icon-CDN request (user-round bundled) | request listener | #426, WL35 | automated (profile-layout-polish.spec.ts); FAILS (iconify request, app bug reported) |

## Mahjong penalty notices (Result tab)

Phases, posts and the markdown file are route-mocked and the page is reached by client-side navigation (see the spec header).

| ID | Behaviour | How to check | Source | Status |
|---|---|---|---|---|
| MJP-01 | Result tab order: 排名規則說明 alert, leaderboard, penalty row, 對局紀錄 · Matches heading; row collapsed, summary `2024-05-22 · <title>` | compareDocumentPosition, `open` attribute | WL23a #362 | automated (mahjong-penalties.spec.ts) |
| MJP-02 | Expanding a row shows the ruling and two game.maj-soul.com paipu links; no `<img>` renders | click summary, link and img counts | WL23a #362 | automated (mahjong-penalties.spec.ts) |
| MJP-03 | No posts: no row and no empty wrapper between the leaderboard and the Matches section | sibling adjacency | WL23a #362 | automated (mahjong-penalties.spec.ts) |
| MJP-04 | PB2 Result tab has no penalty row and never requests the posts API | request listener | WL23a #362 | automated (mahjong-penalties.spec.ts) |
| MJP-05 | Posts API: `?kind=bogus` is 400; a non-UUID tournament id is 200 `[]` | GET | WL23a #362 | automated (mahjong-penalties.spec.ts) |
| MJP-06 | Posts API: a valid unknown tournament UUID is 200 `[]`; a real tournament lists its notices oldest first | GET against a deploy with the service-role key | WL23a #362 | manual (needs the service-role key and the migration; not reachable from a keyless local server) |
| MJDQ-01 | Standings with a penalty-cancelled player: rank cell `取消` (title `依懲處公告取消當月成績`), total struck through, row after the DNF row, ranked players `#1..#3` with no gap, player still in the match list | mocked phases API, computed `text-decoration-line`, row order | mahjong result exclusions | automated (mahjong-result-exclusions.spec.ts) |
| MJDQ-02 | Tournament with no exclusions renders as before (`#1..#3`, `DNF`) and shows no `取消` text or tooltip | mocked phases API, text counts | mahjong result exclusions | automated (mahjong-result-exclusions.spec.ts) |
| MJDQ-03 | axe wcag2a/2aa on the standings table with a `取消` row, light mode: no serious/critical violations (incl. colour-contrast) | AxeBuilder `include('table')` | mahjong result exclusions | automated (mahjong-result-exclusions.spec.ts) |
| MJDQ-04 | Same axe check in dark mode (`colorScheme: 'dark'`, `html.dark`) | AxeBuilder `include('table')` | mahjong result exclusions | automated (mahjong-result-exclusions.spec.ts) |
| MJYK-01 | Player Stats tab: `役滿紀錄 · Yakuman` section follows the `綜合數據 · Overall Statistics` section (DOM order); a monthly cup requests `/yakuman` with no `phase`; no writes, no console errors | mocked APIs, `compareDocumentPosition`, request URL capture | mahjong yakuman list | automated (mahjong-yakuman.spec.ts) |
| MJYK-02 | Mocked rows: id-based (starekingz 大三元, `2024-02-28 · Game 3 · 東1局`, 榮和, `+33,800`), counted (`累計役滿 (13翻)`, 自摸) and double yakuman (`字一色 + 小四喜`, `東2局 1本場`); row count 3, no empty text | mocked yakuman API, `yakuman-row` text | mahjong yakuman list | automated (mahjong-yakuman.spec.ts) |
| MJYK-03 | Empty list `[]`: `本階段無役滿 · No yakuman in this phase` shown, zero rows | mocked yakuman API, `yakuman-empty` | mahjong yakuman list | automated (mahjong-yakuman.spec.ts) |
| MJYK-04 | Invitational with 2 phases: first request carries the default (final) phase `?phase=<id>`; clicking the other phase sub-tab (and back) requests that phase id | mocked phases + yakuman APIs, request URL capture, `aria-pressed` | mahjong yakuman list | automated (mahjong-yakuman.spec.ts) |
| MJYK-05 | Plazma Burst 2 stats tab is unaffected: panel loads, no yakuman section, no request to the mahjong yakuman endpoint, no writes or console errors | mocked PB2 APIs and RPC, request listener | mahjong yakuman list | automated (mahjong-yakuman.spec.ts) |
| MJYK-06 | axe wcag2a/2aa/21a/21aa (incl. colour-contrast) on `[data-testid=yakuman-section]` with mocked rows, light mode, desktop | AxeBuilder `include` | mahjong yakuman list | automated (mahjong-yakuman.spec.ts) |
| MJYK-07 | Same axe check in dark mode (`colorScheme: 'dark'`, `html.dark`) | AxeBuilder `include` | mahjong yakuman list | automated (mahjong-yakuman.spec.ts) |

## Plazma Burst 2

| ID | Behaviour | How to check | Source | Status |
|---|---|---|---|---|
| PB-01 | Game page: title, heading, three tabs, tournament cards | roles | v5.0 plazmaburst-game-page, WL1-B9 | automated (plazmaburst.spec.ts) |
| PB-02 | Background is a fixed cover image that loads | computed style, GET image | W1, #153 | automated (plazmaburst.spec.ts) |
| PB-03 | Rules page renders | h1 | v5.0 plazmaburst-game-page | automated (plazmaburst.spec.ts) |
| PB-04 | Phone: game page does not scroll sideways | overflow | v5.5 tournament-search | automated (plazmaburst.spec.ts) |
| PB-05 | Tournament: title, h1, rules link, four tabs | roles | v5.10 WL2d | automated (plazmaburst.spec.ts) |
| PB-06 | Teams tab lists teams with [TAG] headings | heading text | v5.0 plazmaburst-group-stage | automated (plazmaburst.spec.ts) |
| PB-07 | Result tab: Group Stage / Playoffs switch and bracket round names; no Coming Soon | click Playoffs | v5.0 plazmaburst-playoffs | automated (plazmaburst.spec.ts) |
| PB-08 | Stats tab: three podium radars and the player table | canvas, headers | v5.0 plazmaburst-player-stats, v5.5 mahjong-playstyle-stats | automated (plazmaburst.spec.ts) |
| PB-09 | Phone: every tab fits 375 | overflow on each tab | W3, #155 | automated (plazmaburst.spec.ts) |
| PB-10 | Match page: title pattern, both teams, two tables, no overflow | title regex, heading count | v5.12 fix-pb2-match-overflow, #305 | automated (plazmaburst.spec.ts) |
| PB-11 | Phone: match page stays inside 375 | overflow | #305, #304 | automated (plazmaburst.spec.ts) |
| PB-12 | Unknown or malformed match id: the API and the page both answer 404, and the page shows Match Not Found | GET API + page | v5.12 fix-site-consistency | automated (plazmaburst.spec.ts) |
| PB-13 | Walkover notice (EGG vs ALM) and playoff match title | read live bracket | v5.0 plazmaburst-playoffs | manual (live data) |
| PB-14 | Match page has no overflow at 768, 1024 and 1280 in light and dark | resize loop | v5.12 fix-pb2-match-overflow | manual (fixtures are live data; 375 and 1280 are PB-10/11) |
| PB-15 | Active map tab equals the primary token; VS label readable | computed colour | v5.12 fix-site-consistency, fix-audit-contrast | manual (token lookup) |
| PB-16 | Result of an ended season is within reach on a phone | scroll position at 375x812 | v5.12 fix-tournament-phone-result, #304 | manual (layout judgement) |

## Gartic Phone

| ID | Behaviour | How to check | Source | Status |
|---|---|---|---|---|
| GP-01 | Server HTML lists the sessions without JS; no LOADING ARCHIVES; 動畫接力 not 动画接力 | GET html | v5.13 fix-gartic-list-ssr, fix-gartic-mode-traditional, #167 | automated (garticphone.spec.ts) |
| GP-02 | List: heading, newest first, no `/data/index.json` request | request listener | v5.13 fix-gartic-list-ssr | automated (garticphone.spec.ts) |
| GP-03 | Cards use at most three font sizes; no overflow | computed styles | WL1-B12 | automated (garticphone.spec.ts) |
| GP-04 | `/data/index.json` is served as a list of sessions | GET JSON | v5.5 gartic-phone-page, W46 | automated (garticphone.spec.ts) |
| GP-05 | Replay page: title carries the round; cover shows; arrows start at the first slide | title regex, button states | W16, #168 | automated (garticphone.spec.ts) |
| GP-06 | Down moves from the cover to the first drawing; Down disables at the last frame | click arrows | v5.5 gartic-replay-controls | automated (garticphone.spec.ts) |
| GP-07 | Keyboard arrows move slides | press ArrowDown | v5.5 gartic-replay-controls | manual (key handler needs deck focus; unreliable headless) |
| GP-08 | Unknown and legacy ids show 找不到這場對局 with the generic title; legacy json 404 | open the ids | W15 | automated (garticphone.spec.ts) |
| GP-09 | Unknown session id answers HTTP 404 | GET status | W15, SEO | automated (garticphone.spec.ts) |
| GP-10 | Phone: list and replay fit 375; replay card stays in the viewport | bounding box | WL1-F3 | automated (garticphone.spec.ts) |
| GP-11 | Album hold opens after about 260 ms; effects paint | touch hold timing | v5.18 garticphone-sakuga-fx | manual (touch timing) |
| GP-12 | Overview: arrows and keys move selection; all slide thumbnails visible | overview mode | v5.18 garticphone-overview-and-handoff | manual (effect box geometry) |
| GP-13 | Phone swipes land on the expected slides at 412x915 and 375x667 | CDP touch swipes | v5.18 garticphone-phone-slides | manual (touch gestures) |
| GP-14 | Reduced motion: no canvas effects, opens without the core | emulate reduced motion | v5.18 garticphone-sakuga-fx | manual (effect internals) |
| GP-15 | List-to-album handoff has no flash | frame recorder | v5.18 garticphone-overview-and-handoff | manual (visual timing) |
| GP-16 | Session meta description reads 動畫接力 · 7 條故事鏈 | read meta of a chosen session | v5.13 fix-gartic-mode-traditional | manual (data-dependent session) |
| GP-17 | Arrow pad is enabled / disabled correctly at the edges on phone | tap pad | v5.18 garticphone-phone-slides | manual (touch) |

## Minecraft SMP

| ID | Behaviour | How to check | Source | Status |
|---|---|---|---|---|
| SMP-01 | Page renders; three season links go to their pages.dev sites in new tabs | href and target | v5.5 minecraft-smp-page, smp-season-sites | automated (smp.spec.ts) |
| SMP-02 | Coming Soon button changes text; clipboard stub receives nothing | stub clipboard, click | W13, #165 | automated (smp.spec.ts) |
| SMP-03 | Video does not preload fully, served as mp4; still image served | attribute, HEAD | W14, #166 | automated (smp.spec.ts) |
| SMP-04 | Reduced motion: still image and no video element | emulate reduced motion | W14 | automated (smp.spec.ts) |
| SMP-05 | No horizontal overflow | overflow check | v5.5 minecraft-smp-page | automated (smp.spec.ts) |
| SMP-06 | Transfer size on first visit stays small | network panel | #166 | manual (needs a transfer-size budget) |

## Minecraft UHC links (#289)

| ID | Case | How | Source | Status |
|---|---|---|---|---|
| UHC-N01 | Desktop 麥塊系列 menu lists the UHC list and rules pages, same tab | hover the menu | #289 | automated (minecraftuhc-links.spec.ts) |
| UHC-N02 | Phone menu lists them too and the rules entry navigates | open the menu | #289 | automated (minecraftuhc-links.spec.ts) |
| UHC-N03 | Home UHC card goes to the list page in the same tab, like the SMP card | click the card | #289 | automated (minecraftuhc-links.spec.ts) |
| UHC-N04 | Sitemap lists the UHC list, rules and every tournament once | parse XML | #289 | automated (minecraftuhc-links.spec.ts) |
| UHC-N05 | Desktop keyboard opens the menu, reaches both UHC entries, follows one; Escape closes it | Enter, Tab, Escape | #289 | automated (minecraftuhc-links.spec.ts) |

## Minecraft UHC logos (#289)

| ID | Case | How | Source | Status |
|---|---|---|---|---|
| UHC-L08 | List sidebar logo and background are the repo files | image src and computed style | #289 | automated (minecraftuhc-list.spec.ts) |
| UHC-13 | Tournament page shows the logo credit when stored, no line without one | seeded credit, seeded blank | #289 | automated (minecraftuhc-tournament.spec.ts) |

## Minecraft UHC event timeline

| ID | Case | How | Source | Status |
|---|---|---|---|---|
| UHC-24 | Rough times ("~43 min", "~120 min") stay on one line in one wider time column, a list without one keeps the narrower column, the play-icon link works by keyboard | seeded rows, changed API answer, desktop and 360px, axe light and dark | #289 | automated (minecraftuhc-tournament.spec.ts) |
| UHC-25 | A round ending in "連線中斷 · Lost connection" shows it as the last node with its rough time, icon and video link, and no "獲勝 · Won" line | changed API answer, desktop and 360px, keyboard, axe light and dark | WL20i | automated (minecraftuhc-tournament.spec.ts) |
| UHC-26 | A tournament with a map seed shows "地圖種子 · Map Seed" and the exact digits under the subtitle with a copy button; without a seed there is neither, and a seed alone gives the information tab | seeded rows, changed API answer, desktop and 360px, keyboard, clipboard, axe light and dark | map seed | automated (minecraftuhc-tournament.spec.ts) |
| UHC-27 | A team with its own survival points shows them in the result table, 0 included, in place of its players' sum and in the total; rows stay in placement order | seeded rows, changed API answer, desktop and phone | team points | automated (minecraftuhc-tournament.spec.ts) |

## CTF terminal

| ID | Behaviour | How to check | Source | Status |
|---|---|---|---|---|
| CTF-01 | Terminal page: title, site header and footer, EXIT SESSION, boot text | roles | v5.14 ctf-activity-page, v5.7 ctf-scoring | automated (ctf.spec.ts) |
| CTF-02 | help lists login, logout and the whois quoting hint; whoami says guest | type commands | v5.14 ctf-activity-page, v5.14.1 ctf-whois-spaces | automated (ctf.spec.ts) |
| CTF-03 | ls shows the challenge directory; ls challenges lists weeks and welcome-root | type commands | v5.7 ctf-terminal | automated (ctf.spec.ts) |
| CTF-04 | cat .flag_sample.txt prints the public sample flag | type command | v5.7 ctf-terminal | automated (ctf.spec.ts) |
| CTF-05 | scoreboard prints ranked rows; unknown command is rejected | type commands | v5.7 ctf-scoring | automated (ctf.spec.ts) |
| CTF-06 | Read-only session sends no non-GET request, no Authorization header, no console errors | request listener | v5.14 ctf-activity-page | automated (ctf.spec.ts) |
| CTF-07 | Phone: mobile banner shows and [ACK/OK] dismisses it | tap button | v5.14 ctf-activity-page | automated (ctf.spec.ts) |
| CTF-08 | whois with spaces (unquoted, double, single, extra spaces, single word) sends the full name | route-mocked whois API | v5.14.1 ctf-whois-spaces | automated (ctf.spec.ts) |
| CTF-09 | whois with only quotes falls back to the default target | route-mocked whois API | v5.14.1 ctf-whois-spaces | automated (ctf.spec.ts) |
| CTF-10 | Leaderboard API returns ranked rows | GET JSON | v5.7 ctf-scoring | automated (ctf.spec.ts) |
| CTF-11 | Guest challenge list has the right shape and ignores an operator parameter | GET twice, compare | v5.13 fix-ctf-server-session-full | automated (ctf.spec.ts) |
| CTF-12 | whois answers 200 not-found for an unknown name and a numeric id | GET | W47 | automated (ctf.spec.ts) |
| CTF-13 | Submitting a flag records a solve | `submit <flag>` while logged in | v5.7 ctf-terminal | manual (writes to the database) |
| CTF-14 | login and logout commands work | OAuth round trip | v5.14 ctf-activity-page | manual (OAuth login) |
| CTF-15 | Signed-out list excludes prerequisite-locked challenges | compare with a logged-in list | v5.13 fix-ctf-server-session | manual (needs a login and data) |
| CTF-16 | Members-only submit fails closed when the membership check cannot run | break the bot token | W26, #178 | manual (needs bot-token control) |
| CTF-17 | whois nickname fallback finds a player | known operator name | W47, #199 | manual (needs known database rows) |
| CTF-18 | Expired or no-expiry signed token gives signed out | forge a signed token | v5.14 ctf-session-helper | manual (needs the signing secret) |

## Discord Activities (CTF host and launch)

| ID | Behaviour | How to check | Source | Status |
|---|---|---|---|---|
| ACT-01 | `/activities/*` send the Discord frame-ancestors CSP and no X-Frame-Options | response headers | W33, #185 | automated (ctf.spec.ts) |
| ACT-02 | `/activities/ctf` without a query goes to `/games/ctf` | navigate | v5.14 ctf-activity-page | automated (ctf.spec.ts) |
| ACT-03 | Launch URL makes exactly one document request and one load, ends on `/activities/ctf` with params intact | request and load counters | v5.14.2 activity-launch-no-reload | automated (ctf.spec.ts) |
| ACT-04 | Plain `/` and `/?foo=frame_id` stay on home | navigate | v5.14 ctf-activity-entry | automated (ctf.spec.ts) |
| ACT-05 | frame_id only: server HTML says signing in; no site chrome; only the expected auth console error | GET, console | v5.14 ctf-activity-page | automated (ctf.spec.ts) |
| ACT-06 | Small-window overlay: shown at 340x190 and 340x329, hidden at 340x330 | resize | v5.14.1 ctf-activity-small-window | automated (ctf.spec.ts) |
| ACT-07 | Overlay hidden at 1280x800; its text is at least 12px at 340x190 | font-size | v5.14.1 ctf-activity-small-window | automated (ctf.spec.ts) |
| ACT-08 | Real launch inside the Discord client signs in and shows the terminal | launch the Activity in Discord | v5.14 ctf-activity-entry | manual (real Discord Activity) |
| ACT-09 | Values set on the launch page survive the redirect | needs the Discord SDK | v5.14.2 activity-launch-no-reload | manual (real Discord Activity) |

## Skill-test activity (guest only)

| ID | Behaviour | How to check | Source | Status |
|---|---|---|---|---|
| SKT-01 | Hub answers 200 with and without a debug query; title, heading, 10 slots, guest label | GET, text | v5.14 skill-test-browser, v5.7 skill-test-activity, v5.11 precision-title | automated (brand-tools.spec.ts) |
| SKT-02 | Hub load only reads the leaderboard (GET); no write; no console errors | request listener | v5.14 skill-test-browser, #184 | automated (brand-tools.spec.ts) |
| SKT-03 | Trial card artwork loads (6 images) | naturalWidth | v5.10 WL13, #248 | automated (brand-tools.spec.ts) |
| SKT-04 | Hub has no text under 12px and no sideways scroll | font-size scan | WL1-B6b | automated (brand-tools.spec.ts) |
| SKT-05 | Phone 375: hub fits and lists all slots | overflow | WL1-B6b, v5.14 skill-test-browser | automated (brand-tools.spec.ts) |
| SKT-06 | Timers stay at start value until the first action (PIANO CADENCE, modules) | open a round, read the timer | WL8, W34, #186, #234 | manual (canvas-only; starting a round risks a score write) |
| SKT-07 | A finished round shows the result and (in Discord) submits the score | play a full round | v5.7 skill-test-modules | manual (writes a score) |
| SKT-08 | Scoreboard popup shows live rankings; empty board reads STANDBY // NO_DATA | open the popup in a round | v5.7 skill-test-scoreboard, W34 | manual (needs a round) |
| SKT-09 | PIANO CADENCE draws four lanes; APEX TRACK overlay readable at 375 and Esc returns | open each round | v5.7 skill-test-tiles, WL8 | manual (canvas-only) |
| SKT-10 | Module canvas text fits the stage at 375x812 | scripted clicks | v5.11 skill-test-phone-text | manual (canvas-only) |
| SKT-11 | Briefing descriptions are 14px; module 1 title reads 準度 | open a briefing | v5.11 precision-title, WL1-B6b | manual (inside a round) |
| SKT-12 | Characters on trial cards are the intended art (no Minecraft characters) | look at the cards | #248 | manual (visual) |

## Brand

| ID | Behaviour | How to check | Source | Status |
|---|---|---|---|---|
| BRAND-01 | Brand page: title, h1 and the colour / logo / type sections | roles | v5.7 brand-resource-center | automated (brand-tools.spec.ts) |
| BRAND-02 | ZIP link; guidelines file; six logo SVGs served as svg; ZIP served | GET each | v5.7 brand-resource-center, W37, #189 | automated (brand-tools.spec.ts) |
| BRAND-03 | Brand page fits the viewport | overflow | WL1-B11 | automated (brand-tools.spec.ts) |
| BRAND-04 | No hot-linked images on the brand page | img hosts | #173, W21 | automated (brand-tools.spec.ts) |
| BRAND-05 | Dark mode eyebrows compute to amber-600 (#D97706) | computed colour | WL1-F2 | manual (token lookup) |
| BRAND-06 | Heading gaps follow the rule (0 gaps under the rule) | measure gaps | WL1-B1, WL1-B11 | manual (layout rule) |
| BRAND-07 | Each card uses at most three font sizes on /brand | computed styles | WL1-B12 | manual (card selector unstable; Gartic cards are GP-03) |

## Giveaway

| ID | Behaviour | How to check | Source | Status |
|---|---|---|---|---|
| TOOLS-01 | Traditional heading, URL box, pull button disabled until a list is fetched; no Simplified strings | text, disabled | W31, #183 | automated (brand-tools.spec.ts) |
| TOOLS-02 | Page load makes no write requests and no console errors | request listener | v5.7 giveaway-wheel | automated (brand-tools.spec.ts) |
| TOOLS-03 | Fits the viewport and has no text under 12px | scans | WL1-B6a | automated (brand-tools.spec.ts) |
| TOOLS-04 | Pulling a new list clears history and the pending winner | pull with a stubbed API | W30, #182 | manual (pull requires owner login; write path) |
| TOOLS-05 | Pasting a channels URL with a fragment sends the answer id | fetch stub | W31, #183 | manual (page only enables after a real list fetch) |
| TOOLS-06 | Owner can pull winners | real pull | W29, #181 | manual (needs owner login and the bot) |

## Discord link previews

| ID | Behaviour | How to check | Source | Status |
|---|---|---|---|---|
| DC-01 | Home, CTF and a Mahjong tournament keep their own cards (title, banner or thumbnail, buttons) | GET html, parse the embed JSON | WL24, #375 | automated (discord-embeds.spec.ts) |
| DC-02 | Gartic Phone list has its own card, titled like the page | GET html | WL24, #375 | automated (discord-embeds.spec.ts) |
| DC-03 | A Gartic Phone album card names the album and links back to it | GET html | WL24, #375 | automated (discord-embeds.spec.ts) |
| DC-04 | Minecraft SMP has its own card | GET html | WL24, #375 | automated (discord-embeds.spec.ts) |
| DC-05 | PB2 index has its own card | GET html | WL24, #375 | automated (discord-embeds.spec.ts) |
| DC-06 | A PB2 tournament card names the tournament | GET html | WL24, #375 | automated (discord-embeds.spec.ts) |
| DC-07 | A PB2 match card names the tournament, both teams and the score | GET html | WL24, #375 | automated (discord-embeds.spec.ts) |
| DC-08 | Mahjong index has its own card | GET html | WL24, #375 | automated (discord-embeds.spec.ts) |
| DC-09 | Retired sanma page is a 302 to the Mahjong index, which keeps its own card | GET html, maxRedirects 0 | WL24, #375, WL35 #447 | automated (discord-embeds.spec.ts) |
| DC-10 | Unknown ids (album, Mahjong tournament, PB2 tournament, PB2 match) keep the default card | GET html of a zero id | WL24, #375 | automated (discord-embeds.spec.ts) |
| DC-11 | Rules and how-to pages keep the default card | GET html | WL24, #375 | automated (discord-embeds.spec.ts) |
| DC-12 | Pasting a link into Discord shows the card (Discord caches previews: add a `?v=` query) | paste in a test channel | WL24, #375 | manual (Discord renders the card; the crawler is not ours to call) |

## SEO

| ID | Behaviour | How to check | Source | Status |
|---|---|---|---|---|
| SEO-01 | robots.txt has a Sitemap line, blocks /api/, lets Gartic /data json through | GET text | W46, #198 | automated (seo-api.spec.ts) |
| SEO-02 | Sitemap lists static pages, tournaments and Gartic replays at real URLs | parse XML | v5.7 sitemap, W35, #187 | automated (seo-api.spec.ts) |
| SEO-03 | A sample of sitemap URLs answers 200 | GET each | #187 | automated (seo-api.spec.ts) |
| SEO-04 | Each page has one og:url and one canonical, equal and matching its path | parse head | W5, #157 | automated (seo-api.spec.ts) |
| SEO-05 | A stray query string is not in the canonical URL | `?tab=x` | W5 | automated (seo-api.spec.ts) |
| SEO-06 | Share image of each page loads as an image; CTF has its own image | GET each | W27, #156, #179 | automated (seo-api.spec.ts) |
| SEO-07 | Home has twitter card, theme colour, og title and description | parse head | v5.5 share-previews | automated (seo-api.spec.ts) |
| SEO-08 | Icons, manifest and share images are served with the right types | GET each | v5.0 site-icons | automated (seo-api.spec.ts) |
| SEO-09 | Pages carry no hot-linked images from imgur, yo-star or fandom | regex on html | W21, #173 | automated (seo-api.spec.ts) |
| SEO-10 | Vercel analytics and speed-insights scripts are served | GET each | v5.5 header-and-home-cards, #171 | automated (seo-api.spec.ts) |
| SEO-11 | Each page has its own title | compare titles | v5.5 page-seo, #168 | automated (seo-api.spec.ts) |
| SEO-12 | Home head has og:type and og:site_name | parse head | v5.5 share-previews | automated (seo-api.spec.ts) |
| SEO-13 | Home head links the web manifest and icons | parse head | v5.0 site-icons | fixme (FINDING F-04) |
| SEO-14 | Preview builds send X-Robots-Tag noindex; production does not | check a preview deployment | W41, #193 | manual (needs a preview or staging URL) |
| SEO-15 | Discord invite links resolve to a valid server | GET external invites | #162 | manual (external host; not part of a read-only run of our site) |

## Redirects

| ID | Behaviour | How to check | Source | Status |
|---|---|---|---|---|
| RED-01 | Legacy URLs answer 301 (302 for event_week) to their new pages; old brand SVG names 301 to white/black | GET with no redirect following | v5.5 legacy-redirects, W36, W37, #188 | automated (seo-api.spec.ts) |
| RED-02 | Redirect targets answer 200 | follow once | v5.5 legacy-redirects | automated (seo-api.spec.ts) |

## Auth and API guards (no cookie, nothing is written)

| ID | Behaviour | How to check | Source | Status |
|---|---|---|---|---|
| AUTH-01 | Login answers 302 to Discord with a 32-char state matching an HttpOnly cookie | headers | W24, #176 | automated (seo-api.spec.ts) |
| AUTH-02 | Safe return paths are kept in the state cookie | decode cookie | W23, W45 | automated (seo-api.spec.ts) |
| AUTH-03 | No redirect, `//evil.com`, `/%5Cevil.com`, absolute URL fall back to `/` | decode cookie | W23, W45, #197 | automated (seo-api.spec.ts) |
| AUTH-04 | Callback without the state cookie returns to login | headers | W24, #176 | automated (seo-api.spec.ts) |
| AUTH-05 | GET /api/auth/logout is 404 | GET | W25, #177 | automated (seo-api.spec.ts) |
| AUTH-06 | POST /api/giveaway/pull with no login is 401 | POST empty body | W29, #181 | automated (seo-api.spec.ts) |
| AUTH-07 | POST /api/ctf/submit with no login is 401 | POST empty body | W26, #178 | automated (seo-api.spec.ts) |
| AUTH-08 | POST /api/activities/submit with an empty body is rejected (4xx) | POST empty body | W32, #184 | automated (seo-api.spec.ts) |
| AUTH-09 | /api/auth/me reports logged out for no, forged and unsigned cookies | GET with cookies | W28, #180 | automated (seo-api.spec.ts) |
| AUTH-10 | Malformed session cookies never give a 500 on pages or API | GET with cookies | W39, #191 | automated (seo-api.spec.ts) |
| AUTH-11 | Cron endpoint without the secret is 401 | GET | W38, #190 | automated (seo-api.spec.ts) |
| AUTH-12 | Skill-test leaderboard: valid module returns rows, invalid module is 400 | GET | v5.7 skill-test-scoreboard | automated (seo-api.spec.ts) |
| AUTH-13 | Unknown API route is a JSON 404 | GET | v5.7.1 hardening | automated (seo-api.spec.ts) |
| AUTH-14 | OAuth callback verifies state; second host keeps state; Referer fallback ignored | real OAuth flow | #175, #176, #192 | manual (OAuth flow) |
| AUTH-15 | POST /api/auth/logout logs out | POST with a session | W25, #177 | manual (needs a session) |
| AUTH-16 | Login updates name and avatar in the database | log in, read the row | #341 | manual (OAuth + database read) |
| AUTH-17 | POST /api/activities/submit with a forged discordId and no ticket is 401 | valid-body POST | W32, #184 | manual (the check runs after body validation; a valid body would be a write if it regressed) |
| AUTH-18 | Cron with the right secret syncs curse data | call with the secret | W38, #190 | manual (secret write) |

## Discord bot (out of scope for the browser suite)

| ID | Behaviour | How to check | Source | Status |
|---|---|---|---|---|
| BOT-01 | Dice commands (/roll_adv, /sc) compute and format correctly | run in Discord | #202, #204, #220 | manual (Discord bot) |
| BOT-02 | /ping, /room, /dump_ids, /pages, /quaso, /mahjong_pair behave | run in Discord | #203, #222, #218, #206, #216, #205 | manual (Discord bot) |
| BOT-03 | Curse word list, sync cursor and leaderboard stay current | watch a chat | #215, #223, #353 | manual (Discord bot and database) |
| BOT-04 | Answer book and tarot content are acceptable | read the content | #208, #212 | manual (content judgement) |

## Accessibility (axe, desktop)

| ID | Behaviour | How to check | Source | Status |
|---|---|---|---|---|
| A11Y-01 | Home: no serious or critical axe violations | axe | #309 | automated (a11y-axe.spec.ts) |
| A11Y-02 | /brand: none beyond the recorded findings | axe | #306 | automated (a11y-axe.spec.ts) |
| A11Y-03 | /tools/giveaway: none beyond the recorded findings | axe | #306 | automated (a11y-axe.spec.ts) |
| A11Y-04 | /games/ctf: none beyond the recorded findings | axe | #309 | automated (a11y-axe.spec.ts) |
| A11Y-05 | /games/garticphone: none beyond the recorded findings | axe | #306 | automated (a11y-axe.spec.ts) |
| A11Y-06 | /games/minecraftsmp: no violations | axe | #309 | automated (a11y-axe.spec.ts) |
| A11Y-07 | /games/mahjongsoul: none beyond the recorded findings | axe | #309 | automated (a11y-axe.spec.ts) |
| A11Y-08 | Mahjong rules page: none beyond the recorded findings | axe | v5.12 fix-audit-contrast | automated (a11y-axe.spec.ts) |
| A11Y-09 | Mahjong how-to page: none beyond the recorded findings | axe | v5.12 fix-audit-contrast | automated (a11y-axe.spec.ts) |
| A11Y-10 | /games/plazmaburst: none beyond the recorded findings | axe | #306 | automated (a11y-axe.spec.ts) |
| A11Y-11 | PB2 rules page: none beyond the recorded findings | axe | v5.12 fix-audit-contrast | automated (a11y-axe.spec.ts) |
| A11Y-12 | Skill-test hub: none beyond the recorded findings | axe | #309 | automated (a11y-axe.spec.ts) |
| A11Y-13 | Profile Mahjong tab (sanma stats; was the sanma page, A11Y-10 before WL35) | axe | #309, WL35 #447 | automated (a11y-axe.spec.ts) |
| A11Y-14 | Mahjong tournament tabs (info, result, stats) and PB2 teams, result and stats tabs | axe | v5.12 fix-contrast-muted-medals, #306 | automated (a11y-axe.spec.ts) |
| A11Y-15 | Gartic replay page | axe | #309 | automated (a11y-axe.spec.ts) |
| A11Y-16 | Dark mode: home | axe | v5.12 fix-contrast-muted-medals | automated (a11y-axe.spec.ts) |
| A11Y-17 | Dark mode: Mahjong list | axe | v5.12 fix-contrast-muted-medals | automated (a11y-axe.spec.ts) |
| A11Y-18 | Dark mode: PB2 list | axe | v5.12 fix-contrast-muted-medals | automated (a11y-axe.spec.ts) |
| A11Y-19 | Dark mode: brand | axe | v5.12 fix-contrast-muted-medals | automated (a11y-axe.spec.ts) |
| A11Y-F2 | Colour contrast meets AA on brand, ctf, gartic, game lists, rules, how-to, skill-test | axe color-contrast | #306 | fixme (FINDING F-06) |
| A11Y-20 | Keyboard focus ring is visible on every interactive control | Tab through pages | #309 | manual (visual) |
| A11Y-21 | Screen-reader reading order of tournament tabs and tables | NVDA / VoiceOver | #309 | manual (assistive technology) |
| A11Y-22 | UHC rules page: none beyond the recorded findings | axe | #289 | automated (a11y-axe.spec.ts) |

## Test helpers

| ID | Behaviour | How to check | Source | Status |
|---|---|---|---|---|
| HELP-01 | The shared `noHScroll` check passes a page that fits and fails one that scrolls sideways | two static pages served by `page.route`: full width passes, 1400px throws | test tooling | automated (helpers.spec.ts) |

## Findings recorded by this suite

| Finding | Where | Evidence | Test | Status |
|---|---|---|---|---|
| F-01 | `server/api/plazmaburst/tournaments/[id]/matches/[matchId].get.ts:52` | unknown or malformed match id returns 500 "Failed to fetch match details"; page shows 加載失敗 | PB-12 | fixed |
| F-02 | `app/pages/games/garticphone/[id].vue` | unknown session id renders not-found text with HTTP 200 (soft 404) | GP-09 | fixed |
| F-03 | `app/app.vue` | home head has no `og:type` or `og:site_name` | SEO-12 | fixed |
| F-04 | `app/app.vue` / `nuxt.config.ts` | no `<link rel="manifest">` or icon links in the head | SEO-13 | open |
| F-05 | `app/app.vue` | `<html>` has no `lang` on every page (axe html-has-lang) | A11Y-01 to A11Y-12, A11Y-22 (page scans) | fixed |
| F-06 | brand, ctf, gartic list, game lists, rules, how-to, skill-test | axe color-contrast | A11Y-F2 | open |
| F-07 | `/tools/giveaway` | button without a name | A11Y-03 | fixed |
| F-08 | `/games/ctf`, profile Mahjong tab | inputs without labels | A11Y-04, A11Y-13 | fixed |
| F-09 | `/games/mahjongsoul`, `/games/plazmaburst` | icon-only links without names | A11Y-07, A11Y-10 | fixed |
| F-10 | profile Mahjong tab, skill-test | label-content-name-mismatch | A11Y-12, A11Y-13 | fixed |
| F-11 | PB2 tournament Teams tab | team logos without alt; low contrast (both fixed: alt in v5.21, neutral tags 2026-12-02) | A11Y-14 | fixed |

## How to run

```
pnpm install
pnpm exec playwright install chromium

BASE_URL=https://forestwork.vercel.app pnpm e2e                 # both projects
BASE_URL=https://forestwork.vercel.app pnpm e2e --project=desktop
BASE_URL=https://forestwork.vercel.app pnpm e2e -g "HOME-02"    # one case by ID
```

`BASE_URL` defaults to `http://localhost:3000`. Do not point a local dev server at production data with a service-role
key; use a preview deployment or production itself. Traces and other run files land in `test-results/run-*/`, one folder
per local run (`--last-failed` reuses the newest one; CI uses `test-results/` and writes the HTML report to
`playwright-report/`). Both are git-ignored; delete old run folders only while no run is active. Retries are off on purpose:
a failure is a real failure.

## Write specs (local stack only, WL26e #445)

`e2e/*.write.spec.ts` change data in the throwaway local database. They run only through `pnpm e2e:local`, in the desktop project (`profile-cards` and `profile-minecraft` also on the phone project), on a database reset to the seed. `playwright.config.ts` leaves them out of every other run, `e2e/write-fixtures.ts` refuses again at test time, and none is `@smoke`.

| ID | Behaviour | Status |
|---|---|---|
| CTFW-01 | Right flag accepted in the terminal; the same flag again is "already solved"; the solve shows on the leaderboard | automated (ctf-submit.write.spec.ts) |
| CTFW-02 | Wrong flag (and moss-gate's flag in capitals) rejected, nothing saved | automated (ctf-submit.write.spec.ts) |
| CTFW-03 | Locked challenge refused before its prerequisite is solved | automated (ctf-submit.write.spec.ts) |
| CTFW-04 | A player not in the guild is refused | automated (ctf-submit.write.spec.ts) |
| CTFW-05 | No session or a forged cookie: 401 | automated (ctf-submit.write.spec.ts) |
| PEW-01 | Owner edits bond and intro in the dialog; saved, survives a reload; clearing restores the seed | automated (profile-edit.write.spec.ts) |
| PEW-02 | Guest 401, no or foreign Origin 403, too long / multi-line / not text / empty 400, nothing changed | automated (profile-edit.write.spec.ts) |
| PEW-03 | The edited member is the session's, never a body id | automated (profile-edit.write.spec.ts) |
| ASW-01 | `/api/activities/submit`: bad moduleId or score is 400 | automated (activities-submit.write.spec.ts) |
| ASW-02 | Valid numbers without a valid ticket: 401 | automated (activities-submit.write.spec.ts) |
| ASW-03 | Valid ticket stores the attempt for the ticket owner | automated (activities-submit.write.spec.ts) |
| SXP-01 | `/api/cron/sync-xp`: no, wrong or unprefixed bearer is 401 | automated (sync-xp.write.spec.ts) |
| SXP-02 | With the cron secret it writes the XP awards, replaces the invented xp total, and a repeat changes nothing | automated (sync-xp.write.spec.ts) |
| SES-01 | A minted cookie is a session (`/api/auth/me`) | automated (session-cookie.write.spec.ts) |
| SES-02 | Expired, tampered, re-signed or garbage cookie is not | automated (session-cookie.write.spec.ts) |
| CHN-01 | Channels tab for active, inactive and forced-on creators; none for account gone, override off or a hidden link | automated (profile-channels.write.spec.ts) |
| CHN-02 | Card content per state; the channel link opens in a new tab with `noopener noreferrer` | automated (profile-channels.write.spec.ts) |
| CHN-03 | `?tab=channels` deep link; the URL follows the tab | automated (profile-channels.write.spec.ts) |
| CHN-04 | The public profile response carries no private channel fields | automated (profile-channels.write.spec.ts) |
| CHN-05 | 375px owner view, six tabs: row scrolls, no cut labels, page does not scroll sideways, active tab, indicator and focus ring in view | automated (profile-channels.write.spec.ts) |
| CHN-06 | Unlink and re-link keeps a card hidden by an `off` override | automated (profile-channels.write.spec.ts) |
| CHN-07 | Channels tab axe, light and dark, desktop and phone | automated (profile-channels.write.spec.ts) |
| CHN-08 | Screenshots of one card, two cards, a card without an image (desktop and phone, light and dark) and the six-tab row (`SHOTS=1`) | automated (profile-channels.write.spec.ts) |
| CHN-09 | A single card takes half the tab, left aligned, from 640px up; banner flush, avatar across its edge, button bottom right, no overlap or sideways scroll | automated (profile-channels.write.spec.ts) |
| CHN-10 | 375px: a single card is full width, button at least 44px high | automated (profile-channels.write.spec.ts) |
| CHN-11 | Two channels: side by side from 640px at equal height with bottom rows level, stacked at 375px; axe | automated (profile-channels.write.spec.ts) |
| CHN-12 | Recent streams: no heading without videos, one card, the six newest listed; length badge; each a link to Twitch whose accessible name says it plays on this page (CHN-18) | automated (profile-channels.write.spec.ts) |
| CHN-13 | A long title is clamped to two lines; a broken thumbnail shows the Twitch icon | automated (profile-channels.write.spec.ts) |
| CHN-14 | 375px: the video row scrolls inside itself, every video is reachable by keyboard with an unclipped focus ring, no sideways page scroll | automated (profile-channels.write.spec.ts) |
| CHN-15 | Recent streams row axe, light and dark | automated (profile-channels.write.spec.ts) |
| CHN-16 | No thumbnail request while the Channels tab is hidden; thumbnails, not the fallback, after opening it | automated (profile-channels.write.spec.ts) |
| CHN-17 | Banner image, none or broken (fallback); Partner badge, alone and with Inactive; description shown, clamped to two lines or absent | automated (profile-channels.write.spec.ts) |
| CHN-18 | In-page player at 1280px: no player request before a click; one iframe above the row with `video`, `parent` and `autoplay`, at least 400x300, uncovered, focused; title link to Twitch in a new tab. After the click the whole player is in the window, below the header, at 1280x800 and 1366x768 with the card row at the bottom or centred | automated (profile-channels.write.spec.ts) |
| CHN-19 | Another card replaces the player; Enter opens it; Close by keyboard returns focus to the card; Ctrl/meta click opens Twitch, not the player | automated (profile-channels.write.spec.ts) |
| CHN-20 | Tab under 534px wide (375px and 565px windows): new-tab links with that screen-reader text, no sideways scroll; plays from 566px | automated (profile-channels.write.spec.ts) |
| CHN-21 | Narrowing the window or leaving the tab removes the player; widening does not bring it back | automated (profile-channels.write.spec.ts) |
| CHN-22 | Inside a same-origin frame the cards stay new-tab links | automated (profile-channels.write.spec.ts) |
| CHN-23 | axe with the player open, light and dark | automated (profile-channels.write.spec.ts) |
| CHN-24 | Screenshots with the player open (desktop, light and dark) and the 375px links (`SHOTS=1`) | automated (profile-channels.write.spec.ts) |
| CHN-25 | Real `GET /api/members/:id/live` (no Twitch credentials): shown, inactive, YouTube-only, account gone, override off, hidden link and unknown members answer exactly `{live:false,title:null,started_at:null}` with the same `cache-control`; no account id; a bad id is 400 | automated (profile-channels.write.spec.ts) |
| CHN-26 | "Live now" is requested only when the Channels tab opens (not on Overview), once across tab switches and on the `?tab=channels` deep link; never for a creator without a Twitch channel | automated (profile-channels.write.spec.ts) |
| CHN-27 | Navigating from member A to member B resets badge, button and player; each member is asked when its tab opens | automated (profile-channels.write.spec.ts) |
| CHN-28 | Live (stubbed): 「直播中 · Live」 badge (Inactive hidden), 「觀看直播 · Watch live」 button; Enter and Space open the player with `channel`, `parent`, `autoplay`, at least 400x300, uncovered, focused, inside the window at 1280x800 and 1366x768; Close returns focus to the button | automated (profile-channels.write.spec.ts) |
| CHN-29 | The live stream and a past video share one player | automated (profile-channels.write.spec.ts) |
| CHN-30 | A live creator with a channel and no videos can play it (throwaway member) | automated (profile-channels.write.spec.ts) |
| CHN-31 | Not live, a 500 or a lost connection: no badge or button, past videos still play, no other console errors | automated (profile-channels.write.spec.ts) |
| CHN-32 | 375px and 565px: live badge, no button, no sideways scroll (with a control showing the check can fail); button from 566px | automated (profile-channels.write.spec.ts) |
| CHN-33 | Inside a same-origin frame a live channel has the badge and no button | automated (profile-channels.write.spec.ts) |
| CHN-34 | Narrowing the window or leaving the tab removes the live player; it does not come back | automated (profile-channels.write.spec.ts) |
| CHN-35 | axe with the badge and button, and with the live player open, light and dark | automated (profile-channels.write.spec.ts) |
| CHN-36 | Screenshots with the live badge and player (desktop, light and dark) and the 375px badge (`SHOTS=1`) | automated (profile-channels.write.spec.ts) |
| MCP-01 | The Minecraft tab exists only for members with server records; `?tab=minecraft` on others shows the Overview | automated (profile-minecraft.write.spec.ts) |
| MCP-02 | No Minecraft data, mc-heads.net or cape image, or three.js is requested before the tab opens | automated (profile-minecraft.write.spec.ts) |
| MCP-03 | Account switch only with more than one account, most played first; name, skin and seasons follow | automated (profile-minecraft.write.spec.ts) |
| MCP-04 | Season switch lists played seasons, newest selected; dates, version and figures follow; no Warden tile in seasons 1 and 2 | automated (profile-minecraft.write.spec.ts) |
| MCP-05 | The skin turns; the pause button (`aria-pressed`) stops and resumes it | automated (profile-minecraft.write.spec.ts) |
| MCP-06 | Reduced motion starts without rotation | automated (profile-minecraft.write.spec.ts) |
| MCP-07 | Skin failure shows the head, then the name box; no WebGL shows the head | automated (profile-minecraft.write.spec.ts) |
| MCP-08 | A failed request shows an alert; retry loads the tab | automated (profile-minecraft.write.spec.ts) |
| MCP-09 | Minecraft tab axe, light and dark, desktop and phone | automated (inside the MCP-20 test, profile-minecraft.write.spec.ts) |
| MCP-10 | Mojang notice and pack credit; no sideways scroll at 375px | automated (profile-minecraft.write.spec.ts) |
| MCP-11 | Keyboard only: tab, account, pause and season work; season and pause survive leaving the tab | automated (profile-minecraft.write.spec.ts) |
| MCP-12 | A cape is drawn (https URL); the Cape / Elytra switch changes it; 44px buttons and no sideways scroll at 375px | automated (profile-minecraft.write.spec.ts) |
| MCP-13 | No cape, or a failed Mojang lookup, shows no switch; the stats still show | automated (profile-minecraft.write.spec.ts) |
| MCP-14 | A cape image that fails to load leaves the skin, with no switch and no error | automated (profile-minecraft.write.spec.ts) |
| MCP-15 | The cape leaves and returns with the account; a late cape never lands on another account | automated (profile-minecraft.write.spec.ts) |
| MCP-16 | While paused, pressing Cape or Elytra (also the active one, after a drag) shows the back, with the same framing | automated (profile-minecraft.write.spec.ts) |
| MCP-17 | While rotating, pressing Cape or Elytra turns nothing | automated (profile-minecraft.write.spec.ts) |
| MCP-18 | Every SMP figure has a tile in its group, also at 0; no Warden tile in seasons 1 and 2; Distance is 3x3 on desktop | automated (profile-minecraft.write.spec.ts) |
| MCP-19 | A null figure has no tile, and a group with none is hidden | automated (profile-minecraft.write.spec.ts) |
| MCP-20 | Light and dark, project width and 375px: no sideways scroll, no text under 12px, no clipped tile text, axe serious/critical | automated (profile-minecraft.write.spec.ts) |
| MCA-01 | No advancement tree, unlocks or icon is requested until the card is on screen | automated (profile-minecraft-advancements.write.spec.ts) |
| MCA-02 | The card follows the season switch: tree, totals; search and picks reset | automated (profile-minecraft-advancements.write.spec.ts) |
| MCA-03 | The card follows the account switch; a late answer for another season changes nothing | automated (profile-minecraft-advancements.write.spec.ts) |
| MCA-04 | Tab order with earned / total; task, goal and challenge frames | automated (profile-minecraft-advancements.write.spec.ts) |
| MCA-05 | Detail panel: both titles and descriptions, state, date in UTC+8, players, Hidden pill, empty texts | automated (profile-minecraft-advancements.write.spec.ts) |
| MCA-06 | Search in Chinese and English, All / Earned / Missing, match count | automated (profile-minecraft-advancements.write.spec.ts) |
| MCA-07 | Zoom out halves the tree; nodes stay at least 44 by 44 | automated (profile-minecraft-advancements.write.spec.ts) |
| MCA-08 | Keyboard: one tab stop, arrows, Home, End, Enter, Space (desktop) | automated (profile-minecraft-advancements.write.spec.ts) |
| MCA-09 | Mouse drag pans without selecting (desktop) | automated (profile-minecraft-advancements.write.spec.ts) |
| MCA-10 | Phone: a tap brings the details into view | automated (profile-minecraft-advancements.write.spec.ts) |
| MCA-11 | 375px: no sideways scroll; tabs and nodes are 44px; on touch also filters, zoom, search field and Retry | automated (profile-minecraft-advancements.write.spec.ts) |
| MCA-12 | A failed tree or unlocks request shows an alert; retry loads the card | automated (profile-minecraft-advancements.write.spec.ts) |
| MCA-13 | A missing icon becomes a neutral square | automated (profile-minecraft-advancements.write.spec.ts) |
| MCA-14 | Footer credits TorchGod and ccvaults | automated (profile-minecraft-advancements.write.spec.ts) |
| MCA-15 | axe on the card, light and dark, resting, filtered, zoomed out and with a hovered pressed button | automated (profile-minecraft-advancements.write.spec.ts) |
| MCA-16 | Reduced motion: instant scrolling, no node fade | automated (profile-minecraft-advancements.write.spec.ts) |
| MCA-17 | A title with struck words shows `<s>`, no formatting code anywhere, and search finds both words | automated (profile-minecraft-advancements.write.spec.ts) |

## Read-only guarantee

The guarantee covers every spec except the write specs above.

- Pages are loaded and read; the only non-GET requests are the unauthenticated rejected-by-auth probes in `seo-api.spec.ts`
  (POST with no cookie and an empty body: AUTH-06, AUTH-07, AUTH-08). They are expected to answer 401 or 4xx and cannot write.
- No login, no CTF `submit`, no giveaway pull, no skill-test round or score submit, no form submit.
- The CTF whois tests mock the API with `page.route`; nothing is sent to production for them.
- `navigator.clipboard.writeText` is stubbed before any copy-style click (SMP button). Every test gets a fresh browser
  context, so viewport, colour scheme and storage never leak.
- Tournaments and matches are discovered from the pages, never hard-coded, and counts are lower bounds only.
- Nothing under `scripts/` is run, and the dev server is never started by the suite.

## How to add a case

1. Take the next free ID in its prefix (see [`TEST-LIST.md`](TEST-LIST.md) and the tables here). Add a row here only for a manual
   or `fixme` case, or when the source or how to check needs recording.
2. Add `test('PREFIX-NN what it checks', ...)` to the spec for that page (the title must start with the ID), then run
   `node scripts/test-list.mjs`.
3. Use `e2e/helpers.ts` (`get`, `html`, `firstTournament`, `noHScroll`, `stubClipboard`, `watchErrors`). Use web-first
   assertions; avoid `waitForTimeout`. Phone-only or desktop-only: `test.skip(!isMobile, 'phone project only')`.
4. If the assertion fails on production, decide: wrong test (fix it) or app bug (keep it as `test.fixme` with a
   `// FINDING:` comment and add a row to the findings table). Never loosen a check to make it pass.
5. For a new axe finding, add the rule id to `KNOWN_*` in `a11y-axe.spec.ts` and an `A11Y-F*` fixme that targets that rule.
