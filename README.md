# Server Pulse

A private, read-only host monitor below the Pi Roam composer. Select the ticker for CPU, memory, swap, root filesystem and network charts. Only the Pi owner can open or subscribe to this feed. No external API or credentials.

![Server Pulse showing CPU usage and a green health indicator beside the device icon in Pi Roam](docs/images/ticker.png)

Click the ticker to open the dashboard. Select a metric name to pin it to the composer.

<img src="docs/images/dashboard.png" width="678" alt="Server Pulse dashboard showing Pi Roam health and 15 minutes of CPU, RAM, disk, swap and network activity" />

## Install

For Pi Roam 1.11 on Linux, run on the server:

```sh
pi-roam plugin install https://github.com/moor84/pi-roam-server-pulse.git
```

If you already have a local copy of `local.server-pulse`, keep only one installation. The plugin reads Linux `/proc`, checks the root filesystem and probes Pi Roam over loopback. The Lightsail label reflects the original deployment; no AWS account is required.

## Sampling and retention

Samples every five seconds on the Linux server, including when the UI is closed. CPU excludes idle and I/O wait. RAM uses MemAvailable. Network is Ethernet traffic, excluding loopback and tunnel interfaces to avoid double counting. Disk capacity excludes metadata; available space excludes reserved blocks. The last 15 minutes are in memory. Up to 24 hours of one-minute means persist in ~/.local/state/pi/server-pulse/minutes.json. Gaps are not interpolated across outages. Service uptime is for the Pi server process. Turn off local.server-pulse to stop collection.

## Ticker and service health

In sessions, the ticker sits immediately before the device icon. Click the name of any metric or Pi Roam to select the single footer reading. CPU is the default. Selection is local to this browser and origin. The dot shows local Pi Roam HTTP health. A HEAD request to the server's own loopback root every 5 seconds expects a 200 within 2 seconds; responses taking 500 ms or more show amber. The strip shows the last 60 checks, oldest first; grey slots have no sample. A stale connection does not establish a server outage. This is not an external uptime monitor or a test of provider access. RSS is the server process only.
