# CoSpace

A house in the browser for you and your friends. Walk around it together, talk, and watch something on the living-room TV. Rooms are private: you get in with an invitation code.

![The lobby: the house seen from the driveway at dusk](docs/lobby.jpg)

![Three people in the living room, the TV showing its dashboard](docs/house-living.jpg)

![Watching a video together, with the TV remote open](docs/house-tv.jpg)

![The roof terrace at dusk](docs/house-terrace.jpg)

Built with [Babylon.js](https://www.babylonjs.com/) and a tiny Node WebSocket server. There are no image or model files: the house is built from code and every texture is painted on a canvas at load time.

## The house

Two floors on a hillside, with room for a crowd to spread out and 41 places to sit.

- **Ground floor:** a pergola patio with a fire table, the gym, the living room with the TV, the kitchen and dining table, the entry hall, and the garage and maker zone.
- **Upstairs:** the bedroom, the study, a landing with a sofa, and the roof terrace over the garage. The stairs are straight ahead of the front door.

## What you can do

- **Get in with a code.** Open a new room to get a 6-character invitation code, or join with one a friend sent you. The invite button copies a link with the code filled in.
- **See each other move.** Everyone is a little avatar in their own colour, synced in real time across both floors.
- **Talk.** Voice chat with a speaking indicator on name plates. Voices get quieter with distance and much quieter between floors, so each room can hold its own conversation.
- **Watch together on the TV.** Paste a link and it plays on the living-room TV for everyone, in step. See below.
- **Share your screen on the TV.** One presenter at a time; a screen share takes over the TV and pauses whatever was playing.
- **Chat and react.** Messages appear in the chat log and as speech bubbles. Six emoji reactions float up from your avatar.
- **Sit down.** Sofas, armchairs, dining chairs, stools, the desk, the fire tables. Sitting in front of the TV turns your camera to face it.

When nothing is on, the TV shows the time, who is in the house and the invitation code.

### Day and night, on the host's clock

The sky over the house follows the real time of day where the host is. Whoever opens a room shares their time zone, and everyone who joins sees the same sky, worked out from that zone's city and the current time:

- **The sun and the moon are where they really are** for that place. Shadows move through the day, the sun sets behind the hills, and the moon shows its real phase.
- **Day, dusk and night.** Blue sky and sunlight by day, the warm glow at sunrise and sunset, then a dark sky with stars turning about the pole, the Milky Way, and the town lights in the hills.
- **The lamps follow the light.** By day the house is lit by the sun and only a warm accent is left on; at dusk the lamps, light strips and garden lights come up.
- **The host's clock is on show.** The room card shows the host's local time and city (hover it for the next sunrise or sunset), and the TV dashboard shows the same.

Only the name of the time zone (for example `Asia/Taipei`) is sent to the server, never a position. A permanent room from `INVITE_CODES` takes the clock of the first person in, until it empties again. Before you join a room, the lobby shows your own sky.

To see another time of day, add `?time=21:30` to the page URL (the clock carries on from there), and `&speed=600` to run it 600 times faster.

### Watching together

Press `V` (or the TV button) to open the remote, paste a link and choose "Put it on the TV". Anyone in the room can play, pause, scrub, skip or queue the next thing, and it stays in step for everyone, including people who join halfway through. While something plays, the living-room lights dim. Press `T` for theater mode to fill the window.

Links the TV can play:

- **YouTube** videos and Shorts
- **Vimeo** videos
- **Twitch** channels (live) and past broadcasts
- **Direct video files** (`.mp4`, `.m4v`, `.webm`, `.mov`, `.ogv`)

Good to know about the TV:

- Everyone streams the video straight from the site it lives on, so it costs nobody any upload and works for a full room. The server only keeps the shared play position.
- **Netflix, Disney+, Prime Video and the like cannot be embedded** on other sites, so their links are refused. To watch those together, one person plays it in a browser tab and uses "Share screen"; whether the picture comes through depends on that service's copy protection.
- Some YouTube videos have embedding turned off by their owner. The TV says so, and the remote lets you skip to the next one.
- Browsers block sound until you have clicked or pressed a key on the page. If the TV starts silent, the remote shows a "Turn the sound on" button.
- The TV gets quieter as you walk away from it, and is barely audible upstairs.

### Controls

| Action | Keyboard / mouse | Touch |
| --- | --- | --- |
| Walk | `W` `A` `S` `D` or arrows, or click the floor | Joystick, or tap the floor |
| Run | Hold `Shift` | |
| Look around | Drag, scroll to zoom | Drag, pinch to zoom |
| Sit / stand | `E` | Tap the prompt |
| TV remote | `V` | TV button |
| Play / pause the TV | `Space` | Remote |
| Theater mode | `T`, `Esc` to close | Theater button |
| Chat | `Enter`, type, `Enter` | Tap the message box |
| Microphone | `M` | Mic button |
| Reactions | `1` to `6` | Emoji buttons |

## Run it

Needs Node 20.19 or newer (22 recommended).

```bash
npm install
```

```bash
npm run build
```

```bash
npm start
```

Then open http://localhost:3000, enter a name and choose "Open a new room and get a code".

For development, `npm run dev` runs the room server and Vite with hot reload together (open http://localhost:5173). `npm test` runs the server, link-parsing, floor-plan and sky tests.

## Invite your friends

Your friends need to reach the server over **HTTPS**: browsers only allow microphone and screen capture on secure pages (localhost is the one exception). The best fit is any host that runs a long-lived Node process and supports WebSockets, for example Render, Railway, Fly.io or a small VPS behind Caddy. Vercel also works, with some limits (see below).

A `Dockerfile` is included:

```bash
docker build -t cospace .
```

```bash
docker run -p 3000:3000 -e INVITE_CODES=WARM42 cospace
```

Once it is up, share the link from the invite button, or just the code.

### Deploy on Vercel

Import the repository in Vercel and deploy; `vercel.json` has the settings. Vercel serves the built client, and the room server runs as the function in `api/ws.js` (WebSockets on Vercel Functions need Fluid compute, which is on by default for new projects).

It works for a few friends, but Vercel is not a long-lived server, so:

- **Connections are cut when the function reaches its maximum duration**: 5 minutes on Hobby. The client reconnects by itself within a second or two and keeps your microphone on, but a screen share has to be started again. On Pro you can raise `maxDuration` in `vercel.json` up to 800.
- **Rooms live in the memory of one function instance.** Vercel does not promise that everyone reaches the same instance, and an idle instance is discarded, which forgets rooms opened with "Open a new room". Set `INVITE_CODES` in the project's environment variables so a code always works. If friends who used the same code cannot see each other, they landed on different instances; that is the cue to move the room server to an always-on host.

For regular use, keep the client on Vercel and run the room server (`npm start` or the Docker image) on an always-on host:

1. On the room server, set `ALLOWED_ORIGINS` to your Vercel site, e.g. `https://cospace.vercel.app`.
2. In the Vercel project, set `VITE_SERVER_URL` to the room server, e.g. `https://rooms.example.com`, and redeploy.

## Configuration

All optional. Set them as environment variables or in a `.env` file (see `.env.example`).

| Variable | Default | What it does |
| --- | --- | --- |
| `PORT` | `3000` | Port to listen on. |
| `INVITE_CODES` | none | Comma-separated codes for permanent rooms that survive restarts. |
| `ALLOW_ROOM_CREATION` | `true` | Set to `false` so only `INVITE_CODES` work. |
| `MAX_PEERS` | `16` | People per room. Voice is peer to peer, so going much higher needs good connections all round. |
| `TRUST_PROXY` | `false` | Set to `true` behind a reverse proxy so rate limiting sees real addresses. |
| `ALLOWED_ORIGINS` | same origin | Extra origins allowed to open the room socket. |
| `ICE_SERVERS` | Google STUN | WebRTC ICE servers as JSON. Add a TURN server if some friends cannot connect. |
| `VITE_SERVER_URL` | this site | Build-time only: where the client finds the room server when it is hosted somewhere else. |

Add `?quality=high` or `?quality=low` to the page URL to pin the visual quality. By default it starts high and sheds effects if the frame rate drops. `?time=HH:MM` and `?speed=N` change the clock the sky follows (see "Day and night").

## How invitation codes work

- Codes are generated on the server with a cryptographic random source, from 31 unambiguous characters (no `0`/`O` or `1`/`I`/`L`).
- A connection learns nothing about a room, and can send nothing into it, until it presents a valid code.
- Eight wrong codes from one address lock it out for a minute. A connection that never presents a code is closed after 20 seconds.
- A room you opened yourself stays joinable for 15 minutes after the last person leaves, then its code stops working. Rooms live in memory, so they also end when the server restarts. Use `INVITE_CODES` for a code that always works.

## Good to know

- **Voice and screen sharing are peer to peer.** They go directly between browsers (a WebRTC mesh); the server only relays the handshake. This keeps the server tiny, but each presenter uploads one stream per viewer, so for a big group use the TV rather than a screen share when you can.
- **No TURN server by default.** Most home networks connect fine with the built-in STUN servers. Someone on a strict corporate network or some mobile carriers may see the room and chat but get no audio or video until you add a TURN server through `ICE_SERVERS`.
- **Screen sharing needs a desktop browser.** Phones can watch but cannot present.
- **Nothing is stored.** No accounts, no database. The last 40 chat messages of a room are kept in memory for people who join late.

## Project layout

```
server/index.js        HTTP static server + WebSocket room hub (codes, presence, chat, TV state, signalling)
api/ws.js, vercel.json The same room hub as a Vercel Function
shared/room.js         Walkable bounds per floor and spawn points, used by server and client
shared/media.js        Turns a pasted link into something the TV can play
shared/sky.js          Sun and moon positions, sunrise and sunset, time zone to place
src/main.js            Wires the scene, network and media together; the frame loop
src/net.js             WebSocket client
src/rtc.js             WebRTC mesh: microphone, screen share, speaking detection
src/tv.js              The TV's players (YouTube, Vimeo, Twitch, files) and keeping them in step
src/ui.js, style.css   Lobby, HUD, chat, TV remote, toasts
src/controls.js        Keyboard, tap-to-walk, touch joystick
src/scene/layout.js    Floor plan of both levels: rooms, stairs, seats, collision, camera limits
src/scene/builder.js   Mesh and material helpers; merges static geometry per material and lighting zone
src/scene/house.js     The shell, stairs, grounds, signs and lights
src/scene/sky.js       The sky dome (sun, moon, stars, clouds, hills) and the daylight, on the host's clock
src/scene/rooms.js     Furniture, room by room
src/scene/textures.js  Procedural textures (concrete, stone, wood, the dusk sky, lettering, ...)
src/scene/stage.js     Engine, camera, post-processing, adaptive quality
src/scene/avatar.js    Avatars, name plates, speech bubbles, reactions
src/scene/monitor.js   The TV: dashboard, screen share, and the window the video shows through
test/                  Server, link-parsing, floor-plan and sky tests
```

The TV picture is the real YouTube/Vimeo/Twitch player, not a texture: the screen in the 3D scene is a transparent window in the canvas, and the player sits behind it, bent into the same perspective with a CSS transform. That is why people and furniture in front of the TV still cover it.

## License

MIT
