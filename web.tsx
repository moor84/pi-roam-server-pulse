import { defineFacet } from "@earendil-works/pi-roam/v1";
import {
  useHeld,
  useMe,
  Components,
  componentOf,
} from "@earendil-works/pi-roam/v1/web";
import {
  ComposerFooterView,
  type ComposerFooterViewProps,
  composerPart,
} from "@earendil-works/pi-roam/v1/web/transcript";
import { useEffect, useRef, useState, useMemo } from "react";
import { Feed, pulse, type Point, type Snapshot } from "./contract.ts";
import s from "./pulse.module.css";
const live = ["live"] as const,
  history = ["history"] as const;
const metrics = ["cpu", "ram", "disk", "swap", "rx", "tx"] as const;
const names = ["CPU", "RAM", "Disk", "Swap", "Inbound", "Outbound"];
const colors = [
  "#169b87",
  "#6884ee",
  "#b48435",
  "#a079d6",
  "#279dc5",
  "#cf7384",
];
const pct = (v: number) => Math.round(v) + "%";
const bytes = (v: number) =>
  v >= 2 ** 30
    ? (v / 2 ** 30).toFixed(1) + " GiB"
    : v >= 2 ** 20
      ? Math.round(v / 2 ** 20) + " MiB"
      : v >= 1024
        ? Math.round(v / 1024) + " KiB"
        : Math.round(v) + " B";
const duration = (v: number) =>
  [
    v >= 86400 ? Math.floor(v / 86400) + "d" : "",
    (Math.floor(v / 3600) % 24) + "h",
    (Math.floor(v / 60) % 60) + "m",
  ]
    .filter(Boolean)
    .join(" ");
const clock = (t: number) =>
  new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
const key = "server-pulse.metric.v1";
type Metric = (typeof metrics)[number] | "pi";
function storedMetric(): Metric {
  try {
    const id = localStorage.getItem(key);
    return id === "pi" ? "pi" : (metrics.find((k) => k === id) ?? "cpu");
  } catch {
    return "cpu";
  }
}
function status(data: Snapshot, stale: boolean) {
  const h = data.health;
  if (stale || !h) return { label: "Unknown", color: "#92969d" };
  if (h.code !== 200) return { label: "Failed", color: "#df5447" };
  if ((h.ms ?? 0) >= 500) return { label: "Slow", color: "#e79231" };
  return { label: "Healthy", color: "#18aa82" };
}
function Ticker() {
  const me = useMe();
  return me?.kind === "person" && me.owner ? <Owned /> : null;
}
function Owned() {
  const hold = useHeld(Feed, {}, live);
  const [choice, setChoice] = useState(storedMetric);
  useEffect(() => {
    const update = () => setChoice(storedMetric());
    window.addEventListener("storage", update);
    window.addEventListener(key, update);
    return () => {
      window.removeEventListener("storage", update);
      window.removeEventListener(key, update);
    };
  }, []);
  const pin = (id: Metric) => {
    setChoice(id);
    try {
      localStorage.setItem(key, id);
      window.dispatchEvent(new Event(key));
    } catch {
      /* stays local to this composer */
    }
  };
  const [open, setOpen] = useState(false);
  const [time, setTime] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setTime(Date.now()), 5000);
    return () => clearInterval(timer);
  }, []);
  const raw = hold.kind === "ready" ? hold.held.data.live : "";
  const data: Snapshot | null = useMemo(
    () => (raw ? JSON.parse(raw) : null),
    [raw],
  );
  const [received, setReceived] = useState(Date.now);
  useEffect(() => {
    if (raw) setReceived(Date.now());
  }, [raw]);
  if (!data)
    return (
      <span className={s.empty}>
        {hold.kind === "failed" || hold.kind === "unavailable"
          ? "Pi —"
          : "Pi …"}
      </span>
    );
  const n = data.now,
    stale = time - received > 16000;
  const health = status(data, stale),
    idx = choice === "pi" ? -1 : metrics.indexOf(choice);
  const caption =
    choice === "pi" ? "Pi" : idx === 4 ? "↓" : idx === 5 ? "↑" : names[idx];
  const value =
    choice === "pi"
      ? health.label
      : stale
        ? "—"
        : idx > 3
          ? bytes(n[choice]).replace(" ", "") + "/s"
          : pct(n[choice]);
  const warn =
    choice !== "pi" && idx < 4 && n[choice] >= (choice === "swap" ? 85 : 90);
  return (
    <>
      <button
        type="button"
        className={s.ticker}
        data-pulse="ticker"
        title={`Server Pulse · Pi Roam: ${health.label} · ${choice === "pi" ? "Service" : names[idx]} ${value}`}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <i style={{ background: health.color }} />
        <span>
          {caption}{" "}
          <b style={{ color: warn ? "#d18b2d" : undefined }}>{value}</b>
        </span>
      </button>
      {open ? (
        <Dashboard
          data={data}
          stale={stale}
          choice={choice}
          pin={pin}
          close={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}
function Dashboard({
  data,
  choice,
  pin,
  stale,
  close,
}: {
  data: Snapshot;
  choice: Metric;
  pin: (id: Metric) => void;
  stale: boolean;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [range, setRange] = useState(15);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  const past = useHeld(Feed, {}, history),
    raw = past.kind === "ready" ? past.held.data.history : "[]";
  const points: Point[] = useMemo(() => JSON.parse(raw), [raw]);
  const n = data.now;
  const [tail, setTail] = useState<Point[]>([]);
  useEffect(() => {
    setTail((prev) => [
      ...prev.filter((p) => p.t < n.t && p.t > n.t - 60000),
      n,
    ]);
  }, [n]);
  const [cursor, setCursor] = useState<number | null>(null);
  const last = points.at(-1)?.t ?? 0;
  const rows = [
    ...points.filter((p) => p.t >= n.t - range * 60000 && p.t < n.t),
    ...tail.filter((p) => p.t > last && p.t < n.t),
    n,
  ];
  const start = Math.min(rows[0].t, n.t - 5000),
    span = n.t - start;
  const selected =
    cursor === null
      ? null
      : rows.reduce((best, p) =>
          Math.abs(p.t - cursor) < Math.abs(best.t - cursor) ? p : best,
        );
  const display = selected ?? n;
  const axisTime = (t: number) =>
    span < 60000 ? new Date(t).toLocaleTimeString() : clock(t);
  const choose = (x: number, el: SVGSVGElement) => {
    const box = el.getBoundingClientRect();
    setCursor(
      start + span * Math.min(1, Math.max(0, (x - box.left) / box.width)),
    );
  };

  const h = data.health,
    health = status(data, stale);
  function metricButton(id: Metric, label: string, color: string) {
    return (
      <button
        type="button"
        className={s.pin}
        data-metric={id}
        title={`Show ${label} in ticker`}
        aria-pressed={choice === id}
        onClick={() => pin(id)}
      >
        <i style={{ background: color }} />
        {label}
        {choice === id ? <span aria-hidden="true">✓</span> : null}
      </button>
    );
  }
  const detail = [
    `${data.cpus} vCPU · load ${data.load.join(" / ")}`,
    `${bytes((data.ram * display.ram) / 100)} of ${bytes(data.ram)}`,
    `${bytes(data.free)} available · /`,
    `${bytes((data.swap * display.swap) / 100)} of ${bytes(data.swap)}`,
  ];
  return (
    <dialog
      ref={ref}
      className={s.panel}
      aria-label="Server Pulse"
      data-pulse="panel"
      onClose={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) ref.current?.close();
      }}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <div className={s.body} onClick={(e) => e.stopPropagation()}>
        <header>
          <div>
            <h2>Server Pulse</h2>
            <small>
              {stale ? "Updates paused" : (data.server || "Pi Roam")} ·{" "}
              {new Date(n.t).toLocaleTimeString()}
            </small>
          </div>
          <button
            type="button"
            aria-label="Close dashboard"
            className={s.close}
            onClick={() => ref.current?.close()}
          >
            ×
          </button>
        </header>
        <section className={s.service}>
          <div className={s.serviceTitle}>
            {metricButton("pi", "Pi Roam", health.color)}
            <b>{health.label}</b>
            <small>
              {stale
                ? "No recent update"
                : !h
                  ? "Waiting for check"
                  : h.ms === null
                    ? "No HTTP response"
                    : `HTTP ${h.code} · ${h.ms} ms`}
            </small>
          </div>
          <div
            className={s.strip}
            aria-label="Recent service checks"
            title="Local HTTP check every 5 seconds · amber at 500 ms · red on failure"
          >
            {Array.from({ length: 60 }, (_, i) => {
              const v = h?.checks[i - 60 + h.checks.length];
              return (
                <i
                  key={i}
                  style={{
                    background:
                      v === undefined
                        ? "var(--edge)"
                        : v < 0
                          ? "#df5447"
                          : v === 0
                            ? "#e79231"
                            : "#18aa82",
                  }}
                />
              );
            })}
          </div>
          <div className={s.axis}>
            <span>5 min · local HTTP</span>
            <span>
              {h ? bytes(h.rss) + " RSS · " : ""}up {duration(data.pi)}
            </span>
          </div>
        </section>
        <div className={s.bar}>
          {selected ? (
            <button type="button" onClick={() => setCursor(null)}>
              Live ↗
            </button>
          ) : (
            <span>{stale ? "Last sample" : "Live · 5s"}</span>
          )}
          <div>
            {[15, 60, 1440].map((r, i) => (
              <button
                type="button"
                key={r}
                aria-pressed={range === r}
                onClick={() => {
                  setRange(r);
                  setCursor(null);
                }}
              >
                {["15 min", "1 hour", "24 hours"][i]}
              </button>
            ))}
          </div>
        </div>
        <div className={s.grid}>
          {metrics.map((k, i) => {
            const rate = i > 3,
              fmt = rate ? (v: number) => bytes(v) + "/s" : pct;
            const peak = Math.max(...rows.map((p) => p[k])),
              max = rate ? Math.max(peak, 1024) : 100;
            const xy = rows.map((p) => [
              Math.round((300 * (p.t - start)) / (n.t - start)),
              +(66 - (p[k] / max) * 61).toFixed(2),
            ]);
            const path = xy
              .map(
                ([x, y], j) =>
                  (!j || rows[j].t - rows[j - 1].t > 75000 ? "M" : "L") +
                  x +
                  " " +
                  y,
              )
              .join(" ");
            return (
              <section key={k} className={s.card}>
                <div className={s.line}>
                  {metricButton(k, names[i], colors[i])}
                  <strong>{fmt(display[k])}</strong>
                </div>
                <small>
                  {selected
                    ? new Date(selected.t).toLocaleTimeString()
                    : (detail[i] ?? "Peak " + fmt(peak))}
                </small>
                <svg
                  onPointerMove={(e) => {
                    if (e.pointerType === "mouse")
                      choose(e.clientX, e.currentTarget);
                  }}
                  onPointerLeave={(e) => {
                    if (e.pointerType === "mouse") setCursor(null);
                  }}
                  onClick={(e) => choose(e.clientX, e.currentTarget)}
                  style={{ cursor: "crosshair" }}
                  viewBox="0 0 300 70"
                  preserveAspectRatio="none"
                  role="img"
                  aria-label={`${names[i]}, ${fmt(n[k])}, peak ${fmt(peak)}`}
                >
                  <path
                    d="M0 5H300 M0 35H300 M0 66H300"
                    stroke="currentColor"
                    opacity=".1"
                    strokeDasharray="3 4"
                  />
                  <path
                    d={path}
                    fill="none"
                    stroke={colors[i]}
                    strokeWidth="2"
                    vectorEffect="non-scaling-stroke"
                    strokeLinejoin="round"
                  />
                  {selected ? (
                    <line
                      x1={xy[rows.indexOf(selected)][0]}
                      y1="0"
                      x2={xy[rows.indexOf(selected)][0]}
                      y2="68"
                      stroke={colors[i]}
                      opacity=".55"
                    />
                  ) : null}
                  <circle
                    cx={selected ? xy[rows.indexOf(selected)][0] : 299}
                    cy={xy[rows.indexOf(display)][1]}
                    r="3"
                    fill={colors[i]}
                  />
                </svg>
                <div className={s.axis}>
                  <span>{axisTime(start)}</span>
                  <span>
                    {rate ? "Scale " + fmt(max) : "Peak " + fmt(peak)}
                  </span>
                  <span>{axisTime(n.t)}</span>
                </div>
              </section>
            );
          })}
        </div>
        <footer>
          <span>
            Host up <b>{duration(data.uptime)}</b>
          </span>
          <span>Tap a name to pin ✓</span>
        </footer>
        <small>
          {!data.saved ? "History could not be saved. " : ""}
          {past.kind === "ready"
            ? "History from " + clock(rows[0].t)
            : "Loading history…"}{" "}
          · Tap a chart to inspect · 1 min averages after 15 min
        </small>
      </div>
    </dialog>
  );
}
function Footer(props: ComposerFooterViewProps) {
  const { BuiltIn, location } = props;
  return (
    <BuiltIn
      {...props}
      location={
        <>
          <Ticker />
          {location}
        </>
      }
    />
  );
}
export default defineFacet((_host, self) => {
  self.contribute(Components, [
    componentOf(ComposerFooterView, Footer, { replaces: true }),
  ]);
  composerPart(self, {
    slot: "footer",
    part: pulse.id("start-ticker"),
    component: ({ where }) => (where.session === undefined ? <Ticker /> : null),
  });
});
