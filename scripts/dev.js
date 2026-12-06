// Runs the room server and the Vite dev server side by side.
import { spawn } from 'node:child_process';

// Both are started with the current Node binary directly (no npx wrapper), so
// stopping this script reliably stops them too.
const run = (args) => spawn(process.execPath, args, { stdio: 'inherit' });
const children = [run(['--watch', 'server/index.js']), run(['node_modules/vite/bin/vite.js'])];

let stopping = false;
const stop = () => {
  if (stopping) return;
  stopping = true;
  for (const child of children) child.kill();
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
for (const child of children) child.on('exit', stop);
