# CoSpace

A small, warm office in the browser for you and your friends. Walk around, talk, and put your screen up on the huge wall monitor. Rooms are private: you get in with an invitation code.

![The lobby: the office seen from outside its open fourth wall](docs/lobby.jpg)

![Three people in the room with the monitor showing its dashboard](docs/cospace-room.jpg)

![Three people in the room, one presenting on the big monitor](docs/cospace-share.jpg)

Built with [Babylon.js](https://www.babylonjs.com/) and a tiny Node WebSocket server. There are no image or model files: every texture is painted on a canvas at load time.

## What you can do

- **Get in with a code.** Open a new room to get a 6-character invitation code, or join with one a friend sent you. The invite button copies a link with the code filled in.
- **See each other move.** Everyone is a little avatar in their own colour, synced in real time.
- **Talk.** Voice chat with a speaking indicator on name plates. Voices get a little quieter with distance.
- **Share your screen on the big monitor.** One presenter at a time. The monitor's glow follows the picture and lights the lounge. Theater mode shows the stream full-window when you need to read small text.
- **Chat and react.** Messages appear in the chat log and as speech bubbles. Six emoji reactions float up from your avatar.
- **Sit down.** Sofa, armchairs, desks, the window table and the coffee bar all have seats.

When nobody is presenting, the monitor shows the time, who is in the room and the invitation code.

### Controls

| Action | Keyboard / mouse | Touch |
| --- | --- | --- |
| Walk | `W` `A` `S` `D` or arrows, or click the floor | Joystick, or tap the floor |
| Look around | Drag, scroll to zoom | Drag, pinch to zoom |
| Sit / stand | `E` | Tap the prompt |
| Chat | `Enter`, type, `Enter` | Tap the message box |
| Microphone | `M` | Mic button |
| Reactions | `1` to `6` | Emoji buttons |
| Theater mode | `T`, `Esc` to close | Theater button |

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

For development, `npm run dev` runs the room server and Vite with hot reload together (open http://localhost:5173). `npm test` runs the server tests.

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
| `MAX_PEERS` | `12` | People per room. |
| `TRUST_PROXY` | `false` | Set to `true` behind a reverse proxy so rate limiting sees real addresses. |
| `ALLOWED_ORIGINS` | same origin | Extra origins allowed to open the room socket. |
| `ICE_SERVERS` | Google STUN | WebRTC ICE servers as JSON. Add a TURN server if some friends cannot connect. |
| `VITE_SERVER_URL` | this site | Build-time only: where the client finds the room server when it is hosted somewhere else. |

Add `?quality=high` or `?quality=low` to the page URL to pin the visual quality. By default it starts high and sheds effects if the frame rate drops.

## How invitation codes work

- Codes are generated on the server with a cryptographic random source, from 31 unambiguous characters (no `0`/`O` or `1`/`I`/`L`).
- A connection learns nothing about a room, and can send nothing into it, until it presents a valid code.
- Eight wrong codes from one address lock it out for a minute. A connection that never presents a code is closed after 20 seconds.
- A room you opened yourself stays joinable for 15 minutes after the last person leaves, then its code stops working. Rooms live in memory, so they also end when the server restarts. Use `INVITE_CODES` for a code that always works.

## Good to know

- **Media is peer to peer.** Voice and screen sharing go directly between browsers (a WebRTC mesh); the server only relays the handshake. This keeps the server tiny, but each presenter uploads one stream per viewer, so it suits a handful of people, not a crowd.
- **No TURN server by default.** Most home networks connect fine with the built-in STUN servers. Someone on a strict corporate network or some mobile carriers may see the room and chat but get no audio or video until you add a TURN server through `ICE_SERVERS`.
- **Screen sharing needs a desktop browser.** Phones can watch but cannot present.
- **Nothing is stored.** No accounts, no database. The last 40 chat messages of a room are kept in memory for people who join late.

## Project layout

```
server/index.js        HTTP static server + WebSocket room hub (codes, presence, chat, signalling)
api/ws.js, vercel.json The same room hub as a Vercel Function
src/main.js            Wires the scene, network and media together; the frame loop
src/net.js             WebSocket client
src/rtc.js             WebRTC mesh: microphone, screen share, speaking detection
src/ui.js, style.css   Lobby, HUD, chat, toasts
src/controls.js        Keyboard, tap-to-walk, touch joystick
src/scene/layout.js    Floor plan, seats, collision
src/scene/office.js    The room: walls, windows, furniture, lights, light shafts, dust
src/scene/textures.js  Procedural textures (wood, brick, rug, sunset skyline, ...)
src/scene/stage.js     Engine, camera, post-processing, adaptive quality
src/scene/avatar.js    Avatars, name plates, speech bubbles, reactions
src/scene/monitor.js   The big monitor: dashboard, video, ambient glow
test/server.test.js    Server tests
```

## License

MIT
