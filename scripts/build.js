/** 只把前端檔案複製到 dist/，避免伺服器原始碼與本機設定被公開。 */
import { cp, mkdir, rm, writeFile } from 'fs/promises';
import { fileURLToPath } from 'url';
import { renderServiceWorker } from './precache.js';

const root = new URL('..', import.meta.url);
const dist = new URL('dist/', root);

await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });
for (const name of ['index.html', 'manifest.webmanifest', 'sw.js', 'css', 'js', 'shared', 'assets']) {
  await cp(fileURLToPath(new URL(name, root)), fileURLToPath(new URL(name, dist)), { recursive: true });
}
await writeFile(new URL('sw.js', dist), await renderServiceWorker(fileURLToPath(root)));
console.log('已輸出前端檔案到 dist/');
