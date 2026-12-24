import {
  readFileSync,
  statfsSync,
  mkdirSync,
  writeFileSync,
  renameSync,
} from "node:fs";
import { homedir, hostname, release, type, uptime, loadavg, availableParallelism } from "node:os";
import type { Point, Snapshot } from "./contract.ts";
const read = (path: string) => readFileSync(path, "utf8");
const round = (x: number) => Math.round(x * 10) / 10;
const pct = (used: number, total: number) =>
  total > 0 ? round(Math.max(0, Math.min(100, (used * 100) / total))) : 0;
const dir = `${homedir()}/.local/state/pi/server-pulse`,
  file = dir + "/minutes.json";
const metrics = ["cpu", "ram", "swap", "disk", "rx", "tx"] as const;
function counters() {
  const tick = read("/proc/stat")
    .split("\n")[0]
    .trim()
    .split(/\s+/)
    .slice(1, 9)
    .map(Number);
  let rx = 0,
    tx = 0;
  for (const row of read("/proc/net/dev").trim().split("\n").slice(2)) {
    const [name, bytes] = row.trim().split(":");
    if (!/^(ens|eth|enp|eno)/.test(name)) continue;
    const n = bytes.trim().split(/\s+/).map(Number);
    rx += n[0];
    tx += n[8];
  }
  return {
    total: tick.reduce((x, y) => x + y, 0),
    idle: tick[3] + tick[4],
    rx,
    tx,
    at: performance.now(),
  };
}
function osDescription() {
  for (const path of ["/etc/os-release", "/usr/lib/os-release"]) {
    try {
      const name = read(path).match(/^PRETTY_NAME=(.*)$/m)?.[1]
        .trim().replace(/^(['"])(.*)\1$/, "$2");
      if (name) return name;
    } catch {
      // Minimal Linux installations may lack os-release.
    }
  }
  return `${type()} ${release()}`;
}

export function sampler() {
  const server = `${hostname()} · ${osDescription()}`;
  let last = counters(),
    saved = true,
    fast: Point[] = [],
    minutes: Point[] = [],
    bucket: Point[] = [];
  try {
    const rows = JSON.parse(read(file));
    minutes = rows
      .filter(
        (p: Point) =>
          p.t > Date.now() - 86400000 &&
          p.t < Date.now() &&
          metrics.every((k) => Number.isFinite(p[k])),
      )
      .slice(-1440);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") saved = false;
  }
  function sample(): Snapshot {
    const t = Date.now(),
      next = counters(),
      dt = Math.max(0.001, (next.at - last.at) / 1000),
      ticks = next.total - last.total;
    const m = Object.fromEntries(
      [...read("/proc/meminfo").matchAll(/^(\w+):\s+(\d+)/gm)].map((x) => [
        x[1],
        Number(x[2]) * 1024,
      ]),
    );
    const fs = statfsSync("/"),
      disk = fs.blocks * fs.bsize,
      free = fs.bavail * fs.bsize;
    const now = {
      t,
      cpu: pct(ticks - next.idle + last.idle, ticks),
      ram: pct(m.MemTotal - m.MemAvailable, m.MemTotal),
      swap: pct(m.SwapTotal - m.SwapFree, m.SwapTotal),
      disk: pct(fs.blocks - fs.bfree, fs.blocks),
      rx: Math.max(0, Math.round((next.rx - last.rx) / dt)),
      tx: Math.max(0, Math.round((next.tx - last.tx) / dt)),
    };
    last = next;
    fast.push(now);
    if (fast.length > 181) fast.shift();
    if (
      bucket.length &&
      Math.floor(bucket[0].t / 60000) !== Math.floor(t / 60000)
    ) {
      const avg = { ...bucket[0] };
      for (const k of metrics)
        avg[k] = round(bucket.reduce((s, p) => s + p[k], 0) / bucket.length);
      minutes.push(avg);
      minutes = minutes.filter((p) => p.t > t - 86400000).slice(-1440);
      bucket = [];
      try {
        mkdirSync(dir, { recursive: true, mode: 0o700 });
        writeFileSync(file + ".tmp", JSON.stringify(minutes), { mode: 0o600 });
        renameSync(file + ".tmp", file);
        saved = true;
      } catch {
        saved = false;
      }
    }
    bucket.push(now);
    return {
      now,
      server,
      ram: m.MemTotal,
      swap: m.SwapTotal,
      disk,
      free,
      uptime: uptime(),
      cpus: availableParallelism(),
      load: loadavg().map(round),
      pi: process.uptime(),
      saved,
    };
  }
  return {
    sample,
    history: () => [
      ...minutes.filter((p) => !fast.length || p.t < fast[0].t),
      ...fast,
    ],
  };
}
