import { cp, mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const output = path.join(root, 'dist');

await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
await Promise.all([
  cp(path.join(root, 'index.html'), path.join(output, 'index.html')),
  cp(path.join(root, 'admin.html'), path.join(output, 'admin.html')),
  writeFile(
    path.join(output, 'config.js'),
    'window.KNIGHTBOT_BACKEND_URL = "";\n',
    'utf8'
  )
]);
