# HITSENTA

A music timeline game for the browser. A song plays, you aren't told what it is, and you find its place on your line of songs. It runs entirely on GitHub Pages: no server, no accounts, no build step.

## Ways to play

- **Quick match**: joins a public game with whoever is online, or opens one and waits.
- **Play with friends**: makes a room with a four-character code and an invite link. Up to 8 players, robots included.
- **Party mode**: party songs from every decade, plus a *cover shoot* after every third round. A song plays, everyone photographs an album cover for it, the room votes without knowing whose is whose, and the winner gets that song on their line.
- **Sips**: an optional extra for Party mode. Miss and you take a sip. Get it right and you hand one out, or two if you were the only one. The cover shoot winner hands out two, and nobody can be handed more than three per song. Any drink counts.
- **Team mode**: two to four teams, each sharing one line and one purse of sparks. Everyone can name the song and point at a gap; a different captain locks in each round. Works online and on a shared device, classic or party.
- **Share one device**: pass a phone or laptop around, with or without teams.
- **Solo run**: three fuses, and every miss blows one. How long can your line get?

The host picks the **genres and decades** before the game, and so do you before a solo run. With no genre picked, they all play.

Name the song and the artist while it plays to earn sparks, one for each. One spark rules out half of the wrong gaps, three place the song for you.

After each reveal the host can **play the whole song**, and the game waits until they move on. Songs with a checked YouTube video play that; the others open Apple Music's player, which needs a subscription to play more than the preview. There are also links that open the song in Spotify or Apple Music.

## Put it online

1. Push these files to the `main` branch.
2. On GitHub open **Settings → Pages**, set the source to **Deploy from a branch**, and pick `main` and `/ (root)`.
3. The site appears at `https://<user>.github.io/<repository>/` after a minute or so.

## Run it locally

```bash
node tools/serve.mjs
```

```bash
npm test
```

## Change the songs

`tools/songs.txt` holds one song per line: `Title | Artist | Year | genre`, with `party` after the genre if it belongs in Party mode. The genres are `pop`, `rock`, `metal`, `indie`, `soul`, `disco`, `dance`, `hiphop`, `latin`, `country` and `jazz`, and each song has one. After editing it, look up the previews:

```bash
node tools/build-songs.mjs
```

To find a full video for new songs:

```bash
node tools/find-videos.mjs
```

To compare the years with Wikidata:

```bash
node tools/check-years.mjs
```

## How it works

| File | What it does |
| --- | --- |
| `js/engine.js` | The rules. No DOM or network, covered by `tests/`. |
| `js/session.js` | Runs one game: clocks, robots, and who may see what. |
| `js/net.js` | Online rooms and matchmaking over WebRTC, introduced by the free [PeerJS](https://peerjs.com) broker. |
| `js/audio.js` | Plays previews and measures them for the visuals. |
| `js/print.js` | Draws the artwork in code: the disc, and ink for the big year. No image files. |
| `js/scene.js` | The WebGL room: a grid that bends from wall to floor, lit by the disc and rippling to the bass. |
| `js/disc.js` | The big tilted CD, and the rim that runs down with the clock. |
| `js/line.js` | The timeline. |
| `js/palette.js` | One colour per decade. |
| `js/camera.js` | Photos for cover shoots. |

## Good to know

- **The host's browser runs the game.** If the host closes the page, the room closes. Guests who drop out or reload get their seat back.
- **Players connect directly to each other**, so their browsers learn each other's IP address, as in any peer-to-peer app. That includes strangers in a Quick match.
- **Photos** go only to the players in the room, are kept in memory, and are never saved. They are redrawn before sending, which removes location data. Public games have no photo rounds.
- **Song previews** are streamed from Apple's iTunes Search API and are provided courtesy of iTunes. Apple offers them for promoting the music, so keep the Apple Music links in place, and check Apple's terms before using this commercially.
- **Spotify** is only linked to. Its [developer policy](https://developer.spotify.com/policy) rules out games and quizzes, so the clips can't come from Spotify and its player isn't built in.
- **Whole songs** load from YouTube or Apple Music only after someone asks for one. From then on, that service can see the visit, as on any page that embeds it.
- Anyone who opens the browser's developer tools can look up the answer. It's a party game, not a tournament.
