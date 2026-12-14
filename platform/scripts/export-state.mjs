// 从本地 PGlite 导出整个 State，生成云开发数据库可导入的 JSON Lines
// 用法：先停掉后端，再在 platform 目录执行 node scripts\export-state.mjs
import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const dir = '.data';
if (!existsSync(dir)) throw new Error('找不到 .data，先在 platform 目录运行，并确认数据库存在');

const db = new PGlite(dir);
const result = await db.query('SELECT data FROM couple_store WHERE id = 1');
await db.close();

const state = result.rows[0]?.data;
if (!state) throw new Error('没有读到数据');

if (!state.entries) state.entries = [];

const doc = { _id: 'state', value: state, updatedAt: new Date().toISOString() };
await writeFile('store-import.jsonl', JSON.stringify(doc) + '\n', 'utf8');

const size = Buffer.byteLength(JSON.stringify(doc), 'utf8');
console.log(`已导出 store-import.jsonl（${(size / 1024).toFixed(1)} KB）`);
console.log(`用户 ${state.users?.length || 0} / 订单 ${state.orders?.length || 0} / 便笺 ${state.entries?.length || 0}`);
console.log('下一步：云开发控制台 → 数据库 → store → 导入 → 选这个文件');
