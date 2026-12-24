# Putt Luck

Crazy golf for sensible people. And the other way round.

A crazy mini golf game for one to eight players in the web browser, with 48
silly holes, eight golfers with strong opinions, and a Wheel of Luck that
suspends the laws of nature. It is one small server program written in Go. It runs
on its own or in the [arcade launcher](https://github.com/rom/arcadelauncher).

![The title screen](docs/images/title.jpg)

![Grandma's Windmill in 3D](docs/images/garden.jpg)

## What is in it

- **48 holes in eight worlds:** Grandma's Garden, Plunder Bay, Sugar Rush,
  Haunted Hill, Frostbite Fjord, Dino Lava Land, Moon Base Bogey and
  Casino Royale-ish. Windmills, cannons, krakens, ski jumps, loops, a snapping
  T. rex and a black hole in one.
- **1–8 players** on one device, people and computers in any mix.
- **Eight golfers**, from a retired viking to a three-eyed tourist from space,
  each with their own club, voice lines, sulks and victory dance.
- **2D and 3D**, and you can switch in the middle of a round.
- **Eight rule sets:** stroke play, Putt Luck, match play, skins, Stableford,
  last putter standing, speed golf and team best ball, plus house rules.
- **Six difficulties:** super easy, easy, normal, hard, super hard and insane.
- **Course editor** with testing by the computer, files and sharing.
- **Films:** an opening film, an introduction to every world, an award ceremony, and
  a demo mode.
- **Music for every hole and sound effects**, all made by the game itself.
- **Top 10**, for each difficulty and for all.
- **English and Swedish:** choose a flag on the title screen, or in the settings.
- **Settings** for keys, eight themes, colours, text size, graphics and sound, and
  built-in help on everything.
- **Phones, tablets, computers and 4K televisions**, with touch, mouse, keyboard
  or gamepad.
- **Hardened server:** Landlock, seccomp, no capabilities, systemd sandbox,
  SELinux and AppArmor, strict browser policy, TLS.

## Pictures

| | |
|---|---|
| ![Release the Kraken](docs/images/pirate.jpg) Release the Kraken | ![Loop-de-Lollipop](docs/images/candy.jpg) Loop-de-Lollipop |
| ![Casa de Creak](docs/images/haunt.jpg) Casa de Creak | ![Ski Jump](docs/images/frost.jpg) Ski Jump |
| ![Dentist Appointment](docs/images/dino.jpg) Dentist Appointment | ![Black Hole in One](docs/images/space.jpg) Black Hole in One |
| ![The Putt Luck Machine](docs/images/casino.jpg) The Putt Luck Machine | ![Wheel of Luck](docs/images/wheel.jpg) Wheel of Luck |

**The opening film**

![Four of the golfers in the opening film](docs/images/film.jpg)

**The same game in 2D**

![Pinball Wizardry in 2D](docs/images/view-2d.jpg)

**The award ceremony**

![Award ceremony](docs/images/ceremony.jpg)

**Before you play**

| | |
|---|---|
| ![Players](docs/images/players.jpg) Players | ![Course](docs/images/course.jpg) Course |
| ![Rules and difficulty](docs/images/rules.jpg) Rules and difficulty | ![Top 10](docs/images/top10.jpg) Top 10 (sample scores) |
| ![Settings](docs/images/settings.jpg) Settings | ![Help](docs/images/help.jpg) Help |

**Course editor**

![Course editor](docs/images/editor.jpg)

**Phone (in Swedish), tablet and 4K television**

<p>
  <img src="docs/images/phone-title.jpg" alt="Title on a phone, in Swedish" height="420">
  <img src="docs/images/phone-game.jpg" alt="Playing on a phone" height="420">
  <img src="docs/images/tablet.jpg" alt="Title on a tablet" height="420">
</p>

![Title on a 4K television](docs/images/tv-4k.jpg)

## Quick start

You need Go 1.24 or newer.

```bash
make build
```

```bash
./bin/puttluck
```

Open <http://localhost:8098/>. Another port:

```bash
./bin/puttluck -port 9000
```

As a hardened service on Linux:

```bash
sudo scripts/install.sh
```

## How to play

Pull back from the ball like a slingshot and let go. On a keyboard, aim with ← →,
set the power with ↑ ↓ and putt with Space. V switches between 2D and 3D, U takes a
mulligan, and H shows the help. Fewest strokes wins, unless you choose other rules.

## Documentation

| | |
|---|---|
| [Installation](docs/INSTALL.md) | service, certificates, arcade launcher, proxy, troubleshooting |
| [Usage](docs/USAGE.md) | playing, rules, editor, every setting of the server, API |
| [Design](docs/DESIGN.md) | architecture, engine, graphics, sound, tests, extending |
| [Security](docs/SECURITY.md) | threat model, each layer, how to check it |

## Licence

GPL-3.0, see [LICENSE](LICENSE). Bundled: [three.js](https://threejs.org) (MIT) and
the fonts Lilita One and Nunito (SIL Open Font License); their licences are in
`web/vendor` and `web/fonts`.
