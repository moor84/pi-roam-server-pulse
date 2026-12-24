import { contribute, defineFacet } from "@earendil-works/pi-roam/v1";
import { probe } from "./health.ts";
import { admitOwner, ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { Feed, pulse } from "./contract.ts";
import { sampler } from "./sample.ts";
export default defineFacet((host) => {
  let live = "",
    history = "[]";
  const listeners = new Set<() => void>();
  contribute(host, pulse.id("collector"), (self) => {
    const runtime = self.registry(ServerRuntime);
    self.open(
      async () => {
        const collect = sampler();
        let count = 0;
        const checks: number[] = [];
        let pending = false;
        const tick = async () => {
          if (pending) return;
          pending = true;
          try {
            const health = await probe(runtime.value.listening()?.port, checks);
            live = JSON.stringify({ ...collect.sample(), health });
            if (count++ % 6 === 0) history = JSON.stringify(collect.history());
          } catch {
            live = "";
          }
          pending = false;
          for (const f of listeners) f();
        };
        const timer = setInterval(tick, 5000);
        timer.unref();
        return timer;
      },
      (timer) => {
        clearInterval(timer);
      },
    );
  });
  host.serve(
    Feed,
    (_params, _principal, _admitted, self) => {
      const current = self.writable(live),
        past = self.writable(history);
      self.open(
        async () => {
          const refresh = () => {
            current.set(live);
            if (past.value !== history) past.set(history);
          };
          listeners.add(refresh);
          return refresh;
        },
        (f) => {
          listeners.delete(f);
        },
      );
      return {
        live: self.derive([current], ([v]) => v),
        history: self.derive([past], ([v]) => v),
      };
    },
    { admit: admitOwner },
  );
});
