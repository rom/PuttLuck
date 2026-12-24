# Putt Luck: usage

How to play, and how to configure the server. To install it, see
[INSTALL.md](INSTALL.md). Everything about playing is also in the game itself:
**How to play** on the title screen, or **H** at any time.

- [Playing](#1-playing)
- [Rules](#2-rules)
- [Course editor](#3-course-editor)
- [Settings](#4-settings)
- [Configuring the server](#5-configuring-the-server)
- [HTTP API](#6-http-api)

## 1. Playing

Choose the language with the flags in the top right corner. Then:

- **Play:** choose one to eight players (people or computers: Rookie,
  Regular, Pro or Merciless), a course, the rules and the difficulty.
- **Quick round:** straight to the first tee with the last players.
- **Demo:** the computer plays. It also starts by itself when nobody has
  touched anything for a while.
- **Watch the film:** the opening film with all the golfers.

| | Mouse / touch | Keyboard (default) | Gamepad |
|---|---|---|---|
| Aim and power | pull back like a slingshot, let go to putt | ← → aim, Q E finely, ↑ ↓ power | left stick or d-pad aims, LB RB finely, triggers for power |
| Putt, confirm, skip | let go | Space or Enter | A |
| 2D or 3D | button | V | Y |
| Camera | drag beside the ball, wheel or pinch to zoom | C changes camera, J L I K O move it | right stick, X |
| Mulligan (undo a stroke) | button | U or Backspace | left stick press |
| Scorecard | button | T or Tab | Back |
| Aiming guide on/off | | G | |
| Fast forward | | hold Shift | |
| Help, music, full screen | | H, M, F | |
| Pause | button | Esc or P | Start |

Every key can be changed in *Settings → Controls*. All players share one
device and take turns.

### Points and the top 10

Every hole gives 500 points at par, 200 more for each stroke under par and 200
less for each stroke over (never less than 50), 500 extra for a hole in one and
50 per coin. The difficulty multiplies it:

| Super easy | Easy | Normal | Hard | Super hard | Insane |
|---|---|---|---|---|---|
| ×0.5 | ×0.75 | ×1 | ×1.4 | ×1.9 | ×2.5 |

Difficulty changes the size of the hole, how fast the obstacles move, how much of
the aiming guide you see and how steady your hands are. Rounds with holes from
the course editor do not count for the top 10.

## 2. Rules

| Rules | How it works |
|---|---|
| Stroke play | count every stroke, fewest wins |
| Putt Luck | stroke play, but the Wheel of Luck changes the laws of nature before every hole |
| Match play | the most holes won |
| Skins | win a hole outright to take the skin; after a tie it rolls over |
| Stableford | points against par: bogey 1, par 2, birdie 3, eagle 4, hole in one 5 |
| Last putter standing | three lives each; the worst score on a hole costs one |
| Speed golf | the clock runs, and every stroke costs ten seconds |
| Team best ball | odd players against even; the best ball of the team counts |

House rules can be combined with any of them:

- **Stroke limit:** 6 and then +1 (tournament rules), 10, or none.
- **Water, lava and outer space:** +1 stroke, a free drop, or +2 strokes.
- **Turns:** finish the hole, or one stroke each with the farthest ball first.
- **Balls hit each other:** yes or no.
- **Mulligans:** none, 1 or 3 per player.
- **Wheel of Luck:** spin before every hole.

## 3. Course editor

Paint the ground, set heights and slopes, and place windmills, cannons, pipes,
loops, magnets and the rest. Drag things to move them; **R** turns, **Del**
removes, **Ctrl+Z** undoes. *Let the computer try it* checks that the hole can be
finished and suggests a par. *Try it* lets you play it at once.

Courses are saved in your browser. *Export* and *Import* move them as files.
*Share* puts a course on the server for everybody there (if the server allows
it); only your browser can change or delete it afterwards.

## 4. Settings

- **Language:** English or Swedish.
- **Look:** eight themes, any accent colour, text size, less movement.
- **Graphics:** 2D or 3D, quality from Low to Ultra (for 4K screens), aiming guide.
- **Sound:** music and effects.
- **Controls:** every key.

Settings are saved in your browser.

## 5. Configuring the server

Later sources win: defaults, the JSON file from `-config`, environment
variables, flags. An environment variable is the flag in capitals, for example
`PUTTLUCK_PORT=9000`.

```bash
./bin/puttluck -config my.json -port 9000
```

```bash
./bin/puttluck -config my.json -check-config
```

```bash
./bin/puttluck -print-config
```

The file may have `//` comment lines. Unknown names are refused, so that typos
are noticed. `configs/puttluck.json` has every setting.

### Network and files

| JSON | Flag | Default | Meaning |
|---|---|---|---|
| `listen` | `-listen` | `0.0.0.0` | address to listen on (0.0.0.0 = all IPv4, :: = all) |
| `port` | `-port` | `8098` | TCP port of the game |
| `dataDir` | `-data-dir` | `data` | directory for scores.json and courses.json |
| `staticDir` | `-static-dir` |  | serve the web client from this directory instead of the embedded copy (development) |
| `tlsCert` | `-tls-cert` |  | TLS certificate (PEM, full chain); enables HTTPS together with tlsKey |
| `tlsKey` | `-tls-key` |  | TLS private key (PEM) |
| `httpRedirectPort` | `-http-redirect-port` |  | with TLS: plain HTTP port that redirects to HTTPS and serves ACME challenges (0 = off) |
| `acmeWebroot` | `-acme-webroot` |  | directory served at /.well-known/acme-challenge/ on the redirect port (certbot --webroot) |
| `trustedProxies` | `-trusted-proxies` |  | comma separated CIDRs of reverse proxies whose X-Forwarded-For is trusted |
| `frameAncestors` | `-frame-ancestors` | `'self'` | space separated origins allowed to frame the game (CSP frame-ancestors), e.g. the arcade launcher |
| `exitUrl` | `-exit-url` |  | where the Exit button goes when the game is not running inside the arcade launcher (empty = hide) |
| `title` | `-title` | `Putt Luck` | name shown in the browser title |
| `logLevel` | `-log-level` | `info` | debug, info, warn or error |
| `logFormat` | `-log-format` | `text` | text or json |

### Limits

| JSON | Flag | Default | Meaning |
|---|---|---|---|
| `maxRounds` | `-max-rounds` | `2000` | maximum number of rounds kept in memory |
| `maxRoundsPerIp` | `-max-rounds-per-ip` | `12` | maximum number of live rounds per client address |
| `roundTtl` | `-round-ttl` | `6h0m0s` | idle rounds are dropped after this long |
| `minStrokeSeconds` | `-min-stroke-seconds` | `0.8` | a hole finished faster than this per player (server clock) is rejected as implausible |
| `rateLimit` | `-rate-limit` | `20` | API requests per second allowed per client address (burst = 4x) |
| `maxScores` | `-max-scores` | `100` | high score entries kept per difficulty |
| `topN` | `-top-n` | `10` | entries in the top list |
| `courseSharing` | `-course-sharing` | `true` | let players share courses from the editor with everybody on this server |
| `maxCourses` | `-max-courses` | `500` | shared courses kept |

### What new players get

| JSON | Flag | Default | Meaning |
|---|---|---|---|
| `defaultLanguage` | `-default-language` | `auto` | language for new players: en, sv or auto (the browser's) |
| `defaultRules` | `-default-rules` | `stroke` | preselected rules: stroke, luck, match, skins, stableford, survivor, speed or teams |
| `defaultWorld` | `-default-world` | `garden` | preselected course: garden, pirate, candy, haunt, frost, dino, space or casino |
| `defaultDifficulty` | `-default-difficulty` | `normal` | superEasy, easy, normal, hard, superHard or insane |
| `defaultView` | `-default-view` | `3d` | view for new players: 3d or 2d |
| `defaultQuality` | `-default-quality` | `auto` | graphics for new players: auto, low, medium, high or ultra |
| `defaultTheme` | `-default-theme` | `clubhouse` | UI theme for new players: clubhouse, candy, midnight, retro, forest, sunset, paper or contrast |
| `demoIdleSeconds` | `-demo-idle-seconds` | `75` | start the demo after this many idle seconds on the title screen (0 = never) |
| `kiosk` | `-kiosk` |  | start in demo mode and hide the exit button (exhibitions, shop windows) |

### Sandbox

| JSON | Flag | Default | Meaning |
|---|---|---|---|
| `sandbox` | `-sandbox` | `true` | confine the process (master switch for the options below) |
| `sandboxStrict` | `-sandbox-strict` |  | refuse to start if any sandbox mechanism cannot be applied |
| `landlock` | `-landlock` | `true` | restrict file system and network access with Landlock |
| `seccomp` | `-seccomp` | `true` | install a seccomp filter against dangerous system calls |
| `dropCaps` | `-drop-caps` | `true` | drop all Linux capabilities after the listeners are open |
| `noNewPrivs` | `-no-new-privs` | `true` | set no_new_privs |
| `user` | `-user` |  | when started as root: switch to this user after opening the listeners |
| `group` | `-group` |  | group for -user (default: the user's primary group) |

### Signals

`SIGHUP` loads the TLS certificate again. `SIGINT` and `SIGTERM` stop the server
in an orderly way.

## 6. HTTP API

JSON. `POST` needs `Content-Type: application/json` and the same origin.

| Request | Purpose |
|---|---|
| `GET /healthz` | `ok` |
| `GET /api/info` | version, title, defaults, number of holes and what is switched on |
| `GET /api/scores?difficulty=all` | the top list; or one difficulty: `superEasy` … `insane` |
| `POST /api/rounds` | start: `{rules, difficulty, holes, players:[{name, character, cpu}]}` |
| `POST /api/rounds/{id}/holes` | a finished hole: `{hole, results:[{player, strokes, coins, seconds, done}]}` |
| `POST /api/scores` | `{round}`: put a finished round on the top list, once |
| `GET /api/courses`, `GET /api/courses/{id}` | shared courses |
| `POST /api/courses` | share or change: `{id, secret, author, course}` |
| `POST /api/courses/{id}/delete` | `{secret}` |

[SECURITY.md](SECURITY.md#the-trust-model) tells how results are checked.
