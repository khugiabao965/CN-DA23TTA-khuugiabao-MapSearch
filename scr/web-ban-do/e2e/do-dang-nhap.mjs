// Đo thời gian API đăng nhập và riêng phần băm mật khẩu, 30 lần sau 3 lần chạy nháp.
// Chạy: node --disable-warning=ExperimentalWarning e2e/do-dang-nhap.mjs
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../server/app.js';
import { hashPassword, verifyPassword } from '../server/auth.js';
import { openDatabase } from '../server/db.js';

const WARM_UP = 3;
const RUNS = 30;
const PASSWORD = 'mat-khau-thu-1';

// Trung vị (nhỏ nhất – lớn nhất), đơn vị ms
function summary(times) {
  const sorted = [...times].sort((a, b) => a - b);
  const n = sorted.length;
  const median = (sorted[(n - 1) >> 1] + sorted[n >> 1]) / 2;
  return `${median.toFixed(1)} (${sorted[0].toFixed(1)} – ${sorted[n - 1].toFixed(1)})`;
}

const dir = mkdtempSync(path.join(os.tmpdir(), 'ban-do-do-'));
const db = openDatabase(path.join(dir, 'test.db'));
const hash = await hashPassword(PASSWORD);
db.prepare('INSERT INTO users (username, password_hash, created_at) VALUES (?, ?, ?)').run('thu', hash, Date.now());
const server = createApp({ db }).listen(0, '127.0.0.1');
await new Promise((resolve) => server.once('listening', resolve));

try {
  const url = `http://127.0.0.1:${server.address().port}/api/auth/login`;
  const body = JSON.stringify({ username: 'thu', password: PASSWORD });
  const login = [];
  const verify = [];
  for (let i = 0; i < WARM_UP + RUNS; i++) {
    let start = performance.now();
    const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
    await response.text();
    if (!response.ok) throw new Error(`Đăng nhập lỗi: ${response.status}`);
    if (i >= WARM_UP) login.push(performance.now() - start);

    start = performance.now();
    await verifyPassword(PASSWORD, hash);
    if (i >= WARM_UP) verify.push(performance.now() - start);
  }
  console.log(`API đăng nhập:            ${summary(login)}`);
  console.log(`Riêng băm và so mật khẩu: ${summary(verify)}`);
} finally {
  server.close();
  server.closeAllConnections();
  db.close();
  rmSync(dir, { recursive: true, force: true });
}
