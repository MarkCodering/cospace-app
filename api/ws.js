// The room hub as a Vercel Function. Vercel upgrades WebSocket connections to
// the exported http.Server (this needs Fluid compute, the default for new projects).
// The static client is served by Vercel itself, so the hub only answers the socket.

import { createCoSpaceServer, optionsFromEnv } from '../server/index.js';

const app = createCoSpaceServer({ ...optionsFromEnv(), staticDir: false, trustProxy: true });

export default app.server;
