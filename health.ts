// A loopback check of this Pi's HTTP responder; not an internet connectivity probe.
export type Health = {
  ms: number | null;
  code: number;
  checks: number[];
  rss: number;
};
export async function probe(
  port: number | undefined,
  checks: number[],
): Promise<Health> {
  const start = performance.now();
  let code = 0,
    ms: number | null = null;
  if (port)
    try {
      const res = await fetch(`http://127.0.0.1:${port}/`, {
        method: "HEAD",
        redirect: "manual",
        signal: AbortSignal.timeout(2000),
      });
      code = res.status;
      ms = Math.max(1, Math.round(performance.now() - start));
    } catch {
      /* No HTTP response in time */
    }
  const result = code !== 200 ? -1 : ms !== null && ms >= 500 ? 0 : 1;
  checks.push(result);
  if (checks.length > 60) checks.shift();
  return { ms, code, checks, rss: process.memoryUsage.rss() };
}
