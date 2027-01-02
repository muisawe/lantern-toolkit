// Take turns. Builds and pictures use the whole computer, and several people or
// sessions may start them together, so at most two run at a time, and whoever has waited
// longest goes first.
//
//   await turn();   // returns when it is this program's turn, until it ends
//   await card();   // before turn(): the stronger graphics card for this program alone, until it ends. Its memory
//                   // (2 GB) holds one film at full size; three at once filled it and all of them crawled
//
// Quiet hours: when the owner needs the computer, tools/quiet.json says until when (a time with its zone, as
// "2027-01-01T03:30:00+02:00"). Until then one job runs at a time, whatever it is, at the lowest priority, on one
// core where it can choose (`crew`), and after each job the computer rests for as long as the job took, 30 seconds
// at most. When the time has come everything runs at full speed again by itself, also what is waiting then;
// `seats` in the same file: how many jobs at a time from then on, when it should be more than two.
//
//   quiet()                          // milliseconds until the quiet hours end; 0 outside them
//   const back = await borrow();     // for a program that stays open and works now and then: a turn for one piece
//   ...                              // of work, and only in the quiet hours; give it back when the work is done
//   back();

import os from 'node:os';
import path from 'node:path';
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const DIR = path.join(os.tmpdir(), 'lantern-turns');
const HOURS = path.join(path.dirname(fileURLToPath(import.meta.url)), 'quiet.json');
const REST = 30000;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const hours = () => {
  try {
    return JSON.parse(readFileSync(HOURS, 'utf8'));
  } catch {
    return {}; // no such file: no quiet hours
  }
};
export const quiet = () => Math.max(0, Date.parse(hours().until) - Date.now()) || 0;

const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === 'EPERM';
  }
};

// Whatever this program starts from now on is as quiet as it is.
const soften = () => {
  try {
    if (os.getPriority() < 19) os.setPriority(19);
  } catch {}
};

let count = 0;
async function sit(seats, room = '') {
  mkdirSync(DIR, { recursive: true });
  const since = Date.now();
  const ticket = `${room}wait-${since}-${process.pid}-${count++}`;
  writeFileSync(path.join(DIR, ticket), '');
  const first = () => {
    for (const f of readdirSync(DIR).filter((name) => name.startsWith(`${room}wait-`)).sort()) {
      if (f === ticket) return true;
      if (alive(Number(f.slice(room.length).split('-')[2]))) return false;
      rmSync(path.join(DIR, f), { force: true }); // it gave up
    }
    return true;
  };
  let told = false;
  for (;;) {
    for (let i = 0; i < (room || quiet() ? 1 : Math.max(seats, hours().seats ?? 0)) && first(); i++) {
      const seat = path.join(DIR, `${room}${i}`);
      try {
        writeFileSync(seat, String(process.pid), { flag: 'wx' });
        rmSync(path.join(DIR, ticket), { force: true });
        if (quiet() && !room) {
          soften();
          await rested();
        }
        return seat;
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
      console.error(room
        ? 'Waiting for the graphics card: another film is being drawn at full size.'
        : quiet()
        ? `Waiting for a turn: until ${new Date(Date.now() + quiet()).toTimeString().slice(0, 5)} one job runs at a time, so that the owner can work on this computer.`
        : 'Waiting for a turn: other builds or pictures are being made on this computer.');
    }
    await sleep(200);
  }
}

// The rest after the last job, taken by whoever comes next while it holds the seat.
const LAST = path.join(DIR, 'last.json');
async function rested() {
  try {
    const { ended, took } = JSON.parse(readFileSync(LAST, 'utf8'));
    const left = Math.min(took, REST) - (Date.now() - ended);
    if (left > 0 && left <= REST) await sleep(left);
  } catch {} // nobody has worked yet
}
const leave = (seat, began) => {
  const ended = Date.now();
  try {
    if (quiet()) writeFileSync(LAST, JSON.stringify({ ended, took: ended - began }));
  } catch {}
  rmSync(seat, { force: true });
};

let mine = null;
export async function turn(seats = 2) {
  if (mine) return;
  mine = await sit(seats);
  const began = Date.now();
  process.on('exit', () => leave(mine, began));
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => process.exit(1));
}

let cards = null;
export async function card() {
  if (cards) return;
  cards = await sit(1, 'card-');
  process.on('exit', () => rmSync(cards, { force: true }));
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => process.exit(1));
}

let lent = null; // the seats this program has to give back when it ends
export async function borrow() {
  if (!quiet() || mine) return () => {};
  const seat = await sit(1);
  const began = Date.now();
  if (!lent) {
    lent = new Set();
    process.on('exit', () => lent.forEach((s) => rmSync(s, { force: true })));
  }
  lent.add(seat);
  return () => {
    if (!lent.delete(seat)) return;
    leave(seat, began);
  };
}

// How many workers a build may use.
export const crew = (most) => (quiet() ? 1 : most);
