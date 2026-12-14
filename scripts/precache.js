/** 依實際檔案產生 Service Worker 的版本號與預先快取清單（建置與本機伺服器共用） */
import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

const DIRS = ['css', 'js', 'shared', 'assets'];

async function walk(root, dir) {
  const out = [];
  for (const entry of await readdir(join(root, dir), { withFileTypes: true })) {
    const path = `${dir}/${entry.name}`;
    if (entry.isDirectory()) out.push(...await walk(root, path));
    else out.push(path);
  }
  return out;
}

export async function renderServiceWorker(root) {
  const files = ['index.html', 'manifest.webmanifest'];
  for (const dir of DIRS) files.push(...await walk(root, dir));
  files.sort();
  const hash = createHash('sha256');
  const template = await readFile(join(root, 'sw.js'), 'utf8');
  hash.update(template);
  for (const file of files) hash.update(file).update(await readFile(join(root, file)));
  // index.html 以 './' 快取，避免靜態主機把 /index.html 轉址
  const urls = files.map((file) => (file === 'index.html' ? './' : file));
  return template
    .replace("'__BUILD_VERSION__'", JSON.stringify(hash.digest('hex').slice(0, 12)))
    .replace('self.__PRECACHE__ || []', JSON.stringify(urls));
}
