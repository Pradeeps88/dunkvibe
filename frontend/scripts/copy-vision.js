// Puts the body-tracking engine next to its model in public/vision, so the fit scan never loads anything from another server.
// Runs before `dev` and `build`; the copied files are git-ignored because they come from node_modules.
const fs = require('fs');
const path = require('path');
const from = path.join(path.dirname(require.resolve('@mediapipe/tasks-vision')), 'wasm');
const to = path.join(__dirname, '..', 'public', 'vision');
fs.mkdirSync(to, { recursive: true });
for (const f of ['vision_wasm_internal.js', 'vision_wasm_internal.wasm']) fs.copyFileSync(path.join(from, f), path.join(to, f));
