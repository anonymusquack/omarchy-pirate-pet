# Pirate pet

A 1-bit pirate who lives on your [Omarchy](https://omarchy.org) bar, in the empty
stretch between the workspaces and the clock. He strolls the beach, naps in his
hammock, digs for treasure, gets drunk and dances round the campfire, raids
villages, sails off to fight the navy, meets the kraken, and now and then
washes up on a beach without his ship.

![Four moments of his life: a drunken jig, building a ship, a sea battle, a kraken](preview.gif)

## A life, not a slideshow

The scenes play as one story, each starting where the last one left him. He is
always in one of three places:

- **ashore**, his ship tied up at the pier
- **stranded**, on land with no ship (it sank)
- **at sea**, aboard his ship

He has to walk down the pier and board before anything can happen at sea. Losing
a battle, the kraken or a rogue wave sinks his ship, and he washes up on a beach.
Before he can sail again he has to build a new ship out of driftwood. A new
parrot is always followed by losing it. The rules are the `STORY` table at the
end of `src/scenes.js`.

## Scenes

| Group   | Scenes |
|---------|--------|
| Beach   | Beach stroll, Hammock nap, Treasure dig, New parrot, Lost parrot, Rum and a jig |
| Ship    | Set sail, Landfall, New ship |
| Sea     | Into the storm, Sea monster, Kraken wins |
| Waves   | Wave wipeout, Rogue wave, Ride it out, Surf's up |
| Weather | Thunderstorm |
| Village | Village raid, Raid: brawl (wins), Raid: brawl (loses), Raid: burn it down, Raid: cannons |
| Battle  | Sea battle (wins), Sea battle (loses), Sea battle (shark) |

## Install

He needs nothing but Omarchy: no packages, no network. Made and tested on
Omarchy 4.6.

```bash
omarchy plugin add https://github.com/anonymusquack/omarchy-pirate-pet
omarchy bar put gaspe.pirate-pet --after omarchy.workspaces
```

(Use `--after` with whatever workspaces widget your bar has, e.g. a clone of it.)
From a copy of the sources, `./build.sh --install` does the work of the first line.

To remove him, first turn off **Be the screen saver** on his card if you turned
it on (that gives Omarchy's own screen saver back), then:

```bash
omarchy plugin remove gaspe.pirate-pet
```

## On the bar

He takes all the free room where he sits, keeping 10 pixels clear at each
end. After the workspaces, his room starts where they'd end with all ten
desktops open, so he doesn't move as desktops come and go, and it ends a
little short of the clock.

In that room he more or less stays in one spot while the ground slides under
him: walking, he drifts up to 80 pixels either way, and a mad dash or a kraken
can throw him further. The ground only moves when he does.

His world can go on past his room, behind the other widgets, up to the whole
bar: sand, sea, palms, clouds and rain, fainter there so the widgets stay
readable. Two bars on his card set how much of it shows and where his spot is.

He can live anywhere on the bar: drag him (hold and move) to another section.
He's a skull while you drag, and his world opens up again where you drop him.
When a widget beside him grows (a longer clock, a tray drawer sliding out) he
moves over to make way, and back after. The hidden indicators, which open only
while you point at them, open over his world and don't move it.

He fits himself to your bar:

- **Any height, any monitor.** His pixels are always whole dots of the screen,
  so he's crisp at every scale, and how many dots they take depends on how tall
  the bar is. On a low bar the top of the picture is left out, the clouds hang
  lower and the palms are shorter; on a tall one there's more sky, or a bigger him.
- **Any width.** He takes whatever room there is, up to ultrawide.
- **Down the side of the screen** he has a window onto his world, as wide as the
  bar, and stays in the middle of it.

What the mouse does:

- **Hover** to see the scene's name.
- **Right-click** for another scene.
- **Click** for his options. Everything about him can be changed there, see
  [Make him yours](#make-him-yours).

**Put him away** switches him off: his world squeezes down to a skull, the room
goes back to the bar, and nothing moves. The skull tucks in with Omarchy's
hidden indicators (hover the coffee cup to see them), and clicking it brings him
back where he stopped. If the indicators aren't in his section of the bar, the
skull stays in view. As the screen saver he still plays.

He stops while a fullscreen window covers the bar, while the screen is
locked, and after a minute with no keyboard or mouse input (he picks up again
as soon as you're back). While the battery saver power profile is on he
stands still until it's off again, since he's the costliest thing on the
bar. On battery the bar redraws for him half as often.

## Full screen, and as the screen saver

Full screen, the strip becomes the middle of a bigger picture: a sky with the
sun or the moon where the time of day puts it, clouds, gulls, stars, and the
beach or the sea running down to the bottom of the screen. Every monitor gets
its own story.

- **Play full screen**, on his options card, starts it now. Any key or a
  click leaves.
- **Be the screen saver**, on the same card, plays it when the laptop has been
  left alone (moving the pointer closes it too), and when you pick
  Screensaver in Omarchy's System menu.

The same from a terminal or a key binding:

```bash
omarchy-shell gaspe.pirate-pet play      # or: stop, status
```

As the screen saver he follows Omarchy's rules: he starts after `idle.screensaver`
seconds (in `~/.config/omarchy/shell.json`, 150 unless you changed it), not
while Stay Awake is on or a video is playing, and Omarchy still locks the
screen after `idle.lock` seconds, which ends him. With the battery saver on
(and "Rest on battery saver" too) he doesn't start.

Turning him on as the screen saver switches Omarchy's own off (the file
`~/.local/state/omarchy/toggles/screensaver-off`), and turning him off
switches it back. So turn him off *before* you remove the plugin; if you
forgot, `omarchy-toggle screensaver-off off` brings Omarchy's back.

It runs only while it shows: about 2% of one CPU core on a 1920x1200 screen
(5% in a storm), and nothing at all when closed.

## How he stays light

Two things cost: working out the picture, and the bar being redrawn whenever it
changes. `src/engine.js` keeps both small.

**Working it out.** The picture is only ink or no ink, so 32 pixels fit in one
whole number, and most drawing is done on 32 at a time: a row of the sea, a
stretch of sand, or a slice of a palm is a few `&` and `|`. Clouds and ships are
drawn once and then stamped like any other sprite.

**Showing it.** Every frame he shows makes the shell redraw the bar and Hyprland
put it on screen. So the `Player`

- compares each frame with the last, 32 pixels at a time, and hands the widget
  only the runs that changed; the canvas keeps the rest;
- shows nothing at all when a frame comes out the same as the one before;
- moves the background (waves, flames, flags, stars, smoke) 5 times a second.
  In between it draws only the part around the pirate, and the rest just if the
  ground moved, so he himself still moves at the full 10 fps;
- on battery works out only the frames that are shown, half as many;
- (in the widget) ticks on the wall clock's tenths of a second, so that other
  widgets that do so too don't make the bar redraw twice.

The more of his world shows, the more there is to do, most of all in a storm.
Put away as a skull he costs nothing.

## Make him yours

Click him: the first page of his card has what you'd change most, and **Look**,
**Habits** and **Scenes** have the rest. **Back to how he came** undoes it all.

The same settings from a terminal, for this one `omarchy bar set gaspe.pirate-pet
color accent`:

| Setting | Values | What it does |
|---|---|---|
| `width` | pixels, `0`, `10000` | How much of his world shows: that many pixels, `0` for all of his room, `10000` for the whole bar |
| `position` | 0 to 100 (50) | Where in his room he stays, from left to right |
| `size` | 0 to 8 (0) | Screen dots to each of his pixels, as far as the bar is tall enough; `0` fits the bar |
| `color` | empty, `accent`, `urgent`, `warning`, `#rrggbb` | His colour; empty is the bar's own |
| `faint` | true, false | Him and his whole world as faint as the scenery behind the icons |
| `backdrop` | 10 to 100 (40) | How strong that scenery is, in percent |
| `clouds` | true, false | Clouds in fair weather |
| `speed` | 25 to 200 (100) | How fast his life goes, in percent |
| `stroll` | 0 to 150 (80) | How many pixels he walks from his spot before the ground slides instead |
| `scenes` | a list of ids | Only these scenes, e.g. `'["stroll","hammock","rum"]' --json`; `[]` for all |
| `rightClick` | `next`, `fullscreen`, `away`, `nothing` | What a right-click does |
| `fps` | 4 to 30 (10) | Frames per second; fewer is lighter |
| `battery` | true, false | Show every other frame on battery |
| `powerSaver` | true, false | Stand still on the battery saver power profile |
| `idle` | seconds (60) | Rest after this long without mouse or keyboard; `0` for never |
| `desktopSpacing` | true, false | Keep room for ten desktops, so he doesn't move as they come and go |
| `animation` | true, false | `false` puts him away as a skull |
| `screensaver` | true, false (false) | Be the screen saver |
| `fullscreenSize` | 50 to 200 (100) | How big he is in full screen, in percent |

(Add `--json` after `true`, `false` and lists.) Scene ids are the `id:` of each
scene in `src/scenes.js`.

**Draw him yourself.** Every sprite, from his hat to the kraken, can be redrawn:
open `demo.html` in a browser, click a sprite and paint. **Save my drawings**
gives you `pirate-pet-sprites.json`; put it in `~/.config/omarchy/` and he
changes on the spot. Updates of the plugin leave that file alone, and deleting it
brings the original drawings back.

**His words** are in `i18n/en.json`. Add your language beside it (`es.json`,
`pt-BR.json`, ...) and he speaks it when Omarchy does. Translations are welcome.

## Working on him

- `demo.html` is the playground: open it in a browser to play any scene big,
  scrub through it frame by frame, run the story in life mode, or redraw any
  sprite. It loads the files in `src/` directly. If you drop a screenshot of
  your own bar next to it as `bar.png`, the real-size preview sits on it.
- `src/sprites.js` holds the pixel art, `src/pirate.js` builds the pirate from
  parts (hat, face, arms with his hook, legs) for every pose and facing,
  `src/engine.js` is the tiny 1-bit screen and the `Player` that plays scenes
  on the bar, `src/world.js` draws the world around the scenes, and
  `src/scenes.js` holds the scenes and the story rules. `src/custom.js` has the
  colours and drawings people choose themselves.
  Anything in the background should take its time from `amb(t)` (the slow
  clock) rather than `t`, so it doesn't cost a bar redraw every frame.
- `Screensaver.qml` is the full-screen side: the windows, and when to open and
  close them. The shell loads it once, as the plugin's service.
- `MoreOptions.qml` has the further pages of his card, `SliderRow.qml` and
  `SwipeSlider.qml` the bars on it.
- The bar widget (`BarWidget.qml`) loads a single file, `pirate-bundle.js`:
  run `./build.sh` after changing `src/` to rebuild it, or `./build.sh --install`
  to rebuild and copy the plugin into `~/.config/omarchy/plugins/gaspe.pirate-pet`.
  Then `omarchy restart shell`, as a widget already on the bar doesn't pick up
  a new script by itself.

## Licence

[MIT](LICENSE): use him, change him, pass him on.
