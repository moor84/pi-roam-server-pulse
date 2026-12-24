import { obj, str, Server } from "@earendil-works/pi-roam/v1";
import { pulse } from "./plugin.ts";
export { pulse };
export const Feed = pulse.remote("metrics", {
  version: 1,
  params: {},
  hostAddress: () => Server(),
  admission: obj({}),
  state: { live: str(), history: str() },
});
export type Point = {
  t: number;
  cpu: number;
  ram: number;
  swap: number;
  disk: number;
  rx: number;
  tx: number;
};
export type Snapshot = {
  now: Point;
  server: string;
  ram: number;
  swap: number;
  disk: number;
  free: number;
  uptime: number;
  pi: number;
  cpus: number;
  load: number[];
  saved: boolean;
  health?: import("./health.ts").Health;
};
