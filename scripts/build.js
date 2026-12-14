/** 只把前端檔案複製到 dist/，避免伺服器原始碼與本機設定被公開。 */
import { cp, mkdir, rm } from 'fs/promises';
import { fileURLToPath } from 'url';

const root = new URL('..', import.meta.url);
const dist = new URL('dist/', root);

await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });
for (const name of ['index.html', 'css', 'js']) {
  await cp(fileURLToPath(new URL(name, root)), fileURLToPath(new URL(name, dist)), { recursive: true });
}
console.log('已輸出前端檔案到 dist/');
