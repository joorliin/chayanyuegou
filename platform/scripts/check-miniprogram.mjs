import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
const root = resolve('..');
const compiler =
  process.env.WECHAT_COMPILER_DIR || 'D:/微信web开发者工具/code/package.nw/node_modules/wcc-exec';
mkdirSync(resolve(root, 'artifacts'), { recursive: true });
const app = JSON.parse(readFileSync(resolve(root, 'app.json'), 'utf8').replace(/^\uFEFF/, ''));
for (const page of app.pages)
  for (const extension of ['js', 'json', 'wxml', 'wxss'])
    if (!existsSync(resolve(root, `${page}.${extension}`)))
      throw new Error(`Missing ${page}.${extension}`);
for (const file of [
  'pages/couple/index.js',
  'pages/couple/checkout/index.js',
  'services/couple.js',
  'config/couple.js',
]) {
  const result = spawnSync(process.execPath, ['--check', file], { cwd: root, encoding: 'utf8' });
  if (result.status !== 0) throw new Error(result.stderr);
}
for (const [exe, ext] of [
  ['wcc.exe', 'wxml'],
  ['wcsc.exe', 'wxss'],
]) {
  const result = spawnSync(
    resolve(compiler, exe),
    ['-o', `artifacts/couple-${ext}.js`, ...app.pages.map((p) => `${p}.${ext}`)],
    { cwd: root, encoding: 'utf8' },
  );
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(result.stderr || result.stdout);
}
console.log(
  'PASS native: all registered files exist, JS syntax valid, WeChat WXML and WXSS compilers passed.',
);
