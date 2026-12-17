# Tracklight

A music timeline game for the browser. A song plays, you aren't told what it is, and you find its place on your line of songs. It runs entirely on GitHub Pages: no server, no accounts, no build step.

## Ways to play

- **Quick match**: joins a public game with whoever is online, or opens one and waits.
- **Play with friends**: makes a room with a four-character code and an invite link. Up to 8 players, robots included.
- **Party mode**: party songs from every decade, plus a *cover shoot* after every third round. A song plays, everyone photographs an album cover for it, the room votes without knowing whose is whose, and the winner gets that song on their line.
- **Share one device**: pass a phone or laptop around, classic or party.
- **Solo run**: three fuses, and every miss blows one. How long can your line get?

Name the title or artist while a song plays to earn sparks. One spark rules out half of the wrong gaps, three place the song for you.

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

`tools/songs.txt` holds one song per line: `Title | Artist | Year`, with `| party` at the end if it belongs in Party mode. After editing it, look up the previews:

```bash
node tools/build-songs.mjs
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
| `js/scene.js` | The WebGL light rail and floor. |
| `js/line.js` | The glass-tube timeline. |
| `js/camera.js` | Photos for cover shoots. |

## Good to know

- **The host's browser runs the game.** If the host closes the page, the room closes. Guests who drop out or reload get their seat back.
- **Players connect directly to each other**, so their browsers learn each other's IP address, as in any peer-to-peer app. That includes strangers in a Quick match.
- **Photos** go only to the players in the room, are kept in memory, and are never saved. They are redrawn before sending, which removes location data. Public games have no photo rounds.
- **Song previews** are streamed from Apple's iTunes Search API and are provided courtesy of iTunes. Apple offers them for promoting the music, so keep the Apple Music links in place, and check Apple's terms before using this commercially.
- Anyone who opens the browser's developer tools can look up the answer. It's a party game, not a tournament.
