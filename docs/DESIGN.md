# Putt Luck: design and architecture

- [Goals](#1-goals)
- [Overview](#2-overview)
- [The server](#3-the-server)
- [The game engine](#4-the-game-engine)
- [Golfers and graphics](#5-golfers-and-graphics)
- [Sound](#6-sound)
- [Screens, input and languages](#7-screens-input-and-languages)
- [The arcade launcher](#8-the-arcade-launcher)
- [Tests](#9-tests)
- [Extending the game](#10-extending-the-game)

## 1. Goals

- Feel like the classic crazy mini golf games: silly courses, simple putting,
  real ball physics, and a lot of character.
- One file to install, nothing to download from other sites, playable on
  phones, tablets, computers and 4K televisions.
- The same course must behave exactly the same in 2D and 3D, for people and
  for computer players.
- Assume that the server is attacked: see [SECURITY.md](SECURITY.md).

## 2. Overview

```
 browser                                          server (Go, one static binary)
 ┌───────────────────────────────────────────┐    ┌──────────────────────────────┐
 │ main.js  title, menus, films, rounds      │    │ cmd/puttluck      start, stop │
 │   ├ play.js      a round, turn by turn    │    │ internal/config   settings    │
 │   ├ films.js     opening film, demo       │    │ internal/server   HTTP, TLS   │
 │   ├ editor.js    course editor            │JSON│ internal/game     scoring     │
 │   └ audio.js     music and effects        │◄──►│ internal/store    scores.json │
 │ core/  level · physics · ai · rules       │    │                   courses.json│
 │ render3d/ (three.js)  render2d/ (canvas)  │    │ internal/sandbox  confinement │
 │ characters/  the eight golfers            │    │ web/   client, embedded       │
 └───────────────────────────────────────────┘    └──────────────────────────────┘
```

The browser plays the game. The server delivers it, keeps the top 10 and the
shared courses, and works out the scores that count. If the server goes away
in the middle of a round, the round can still be finished.

Frameworks: the Go standard library with `golang.org/x/sys` on the server, and
[three.js](https://threejs.org) in the browser. The client is plain ES modules:
no build step, and `web/vendor/three.bundle.js` is part of the repository.

## 3. The server

| Package | Job |
|---|---|
| `internal/config` | defaults, JSON file, environment and flags, in one table, so every setting exists in all four; validation |
| `internal/server` | static files with a strict content security policy, API, rate limits, TLS with certificate reload |
| `internal/game` | catalogue of holes and pars (read from the embedded level files), checks and scoring of rounds, validation of shared courses |
| `internal/store` | `scores.json` and `courses.json`, written atomically |
| `internal/sandbox` | user switch, capabilities, `no_new_privs`, Landlock, seccomp |

**A round** starts with `POST /api/rounds`. After each hole the client reports
strokes, coins and time per player. The server checks the report against the
limits of the hole and its own clock, and adds up the points. `POST /api/scores`
puts the finished round on the list. The points shown in the browser use the same
formula (`holeScore` in `rules.js` mirrors `HolePoints` in `round.go`: change both).

## 4. The game engine

`web/js/core` knows nothing about the screen, so the same code runs in the
browser, in the tests and in the computer player's head.

**Levels** (`level.js`, `web/levels/*.json`) are text maps: one character for
each cell of ground, an optional map of heights and slopes, and a list of
objects. From that come surfaces, walls with slanted and round corners, and
obstacles. There are eight worlds with six holes each. The editor writes the
same format.

**Physics** (`physics.js`) runs in fixed steps of 1/240 second. Moving
obstacles are functions of time, not simulated bodies. A shot is therefore
completely repeatable: the aiming guide and the computer players look into the
future with the code that later moves the ball. Balls roll with friction
for each surface, run down slopes, fly off ramps, bounce, hit moving sails and
pendulums, and can lip out of the hole when they are too fast.

**Computer players** (`ai.js`) first work out how far every spot is from the
hole, around walls and through pipes. Then they try many shots with the real
physics, take the best, and blur it by their skill. Without the blur, the same
code proves in the tests that every hole can be finished.

**Rules** (`rules.js`) hold the eight rule sets, the house rules, the
difficulties and the Wheel of Luck. A wheel sector or a difficulty is only a set
of changes to the physics: gravity, friction, bounce, sizes, obstacle speed,
wind, or a hole that attracts the ball.

## 5. Golfers and graphics

There are no model files. Each golfer in `characters/cast.js` is **sculpted**:
simple shapes melt together as signed distance fields (`sdf.js`), and become a
smooth mesh with colours, ambient occlusion and bone weights in worker threads
when the game loads. Knitting, tartan, hair, fur, sequins, skin and hammered
metal are worked out per pixel in the shader (`material.js`), so they stay
sharp in a close-up on a 4K screen.

`rig.js` holds the skeleton, inverse kinematics for hands and feet, and the
face: eyes that follow the ball, eyelids, brows, and a mouth that moves.
`anim.js` holds the movements as functions of time, so any two can be blended:
walking, putting, waiting, waving, sulking, and a victory dance of
each golfer's own.

| View | How |
|---|---|
| 3D (`render3d/`) | three.js with physically based light, shadows, bloom and particles. Ground, borders, water and lava are drawn by shaders from world coordinates. Cameras: behind the ball, from above, film cameras. |
| 2D (`render2d/`) | a canvas seen from above. Golfers and obstacles are pictures of the 3D models (`web/img/sprites.webp`), so both views look related. |

Both have the same interface (`load`, `shot`, `play`, `frame` …), so films,
rounds and the title screen do not know which one is used, and you can switch
in the middle of a round. Quality *Auto* measures the frame rate and adapts the
resolution and effects.

**Films** (`films.js`) are scripts of camera shots, movements, captions and
music on a real course: the opening film, the introduction of each world, the
award ceremony and the demo. Any key skips them.

## 6. Sound

`audio.js` makes everything with the Web Audio API; there are no sound files.
Each world has its own band and style, and each hole its own key, tempo and
variation of the tune, so every level has its own music. Sound effects follow
the physics: a hard hit sounds harder, and sounds come from the side where they
happen.

## 7. Screens, input and languages

- Layouts adapt from small phones in either direction to 4K televisions; text
  scales with the screen and can be set larger. Everything can be reached with
  touch, mouse, keyboard or gamepad.
- `themes.css` holds the eight themes as CSS variables.
- `input.js` turns keys and gamepad buttons into actions, and keys can be rebound.
- `i18n.js`: the English text is the key, `lang/sv.js` has the Swedish. A test
  finds missing translations, in the level files too.
- Settings are kept in `localStorage` under `puttluck.settings.v1`.

## 8. The arcade launcher

`arcade.js` notices when the game runs inside a frame, and shows an Exit button
that sends the launcher's own exit message. The files in `deploy/arcade`
describe the game to the launcher: how to start it, how to read its scores,
which keys a gamepad maps to, and where it keeps the language.
See [INSTALL.md](INSTALL.md#4-in-the-arcade-launcher).

## 9. Tests

| Command | What |
|---|---|
| `make test-go` | configuration, scoring, storage, HTTP, TLS, and the sandbox in real child processes |
| `make test-js` | levels, physics, rules, texts, and that every hole can be finished |
| `make test-browser` | plays a running server in Chromium: mouse, touch, keyboard, all rule sets, editor, settings, demo, both views |
| `make vet` | static checks |

`make test-browser` needs a running server and Node.js with Playwright.
Start the server with a high `-rate-limit` for it.

## 10. Extending the game

- **A hole:** add it to `web/levels/<world>.json`, or build it in the editor and
  export it. `make test-js` tells whether it can be finished, and the editor
  suggests a par.
- **A language:** copy `web/js/lang/sv.js`, register it in `i18n.js` and draw a
  flag in `flags.js`.
- **A golfer:** add an entry to `CAST` in `characters/cast.js`, then make the
  portraits with `tools/images.mjs`.
- **A theme:** a block of variables in `themes.css`.
- **A new three.js:** `tools/vendor.sh`.

While you work on the client, let the server read it from disk:

```bash
make dev
```
