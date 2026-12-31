// Take turns. Builds and pictures use the whole computer, and several people or
// sessions may start them together, so at most two run at a time, and whoever has waited
// longest goes first.
//
//   await turn();   // returns when it is this program's turn, until it ends

import os from 'node:os';
import path from 'node:path';
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === 'EPERM';
  }
};

let mine = null;
export async function turn(seats = 2) {
  if (mine) return;
  const dir = path.join(os.tmpdir(), 'lantern-turns');
  mkdirSync(dir, { recursive: true });
  const since = Date.now();
  const ticket = `wait-${since}-${process.pid}`;
  writeFileSync(path.join(dir, ticket), '');
  const first = () => {
    for (const f of readdirSync(dir).filter((name) => name.startsWith('wait-')).sort()) {
      if (f === ticket) return true;
      if (alive(Number(f.split('-')[2]))) return false;
      rmSync(path.join(dir, f), { force: true }); // it gave up
    }
    return true;
  };
  let told = false;
  for (;;) {
    for (let i = 0; i < seats && first(); i++) {
      const seat = path.join(dir, String(i));
      try {
        writeFileSync(seat, String(process.pid), { flag: 'wx' });
        mine = seat;
        rmSync(path.join(dir, ticket), { force: true });
        process.on('exit', () => rmSync(seat, { force: true }));
        for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => process.exit(1));
        return;
      } catch (error) {
        if (error.code !== 'EEXIST') throw error;
        // Somebody sits here. If that program is gone, the seat is free.
        let pid = 0;
        try {
          pid = Number(readFileSync(seat, 'utf8'));
        } catch {}
        if (pid && !alive(pid)) rmSync(seat, { force: true });
      }
    }
    if (!told && Date.now() - since > 5000) {
      told = true;
      console.error('Waiting for a turn: two other builds or pictures are being made on this computer.');
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
}
