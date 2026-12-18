import dgram from 'node:dgram';

export const DEFAULT_DISCOVERY_PORT = 41234;
export const DEFAULT_MULTICAST_GROUP = '239.255.77.77';
export const DISCOVER_PROBE_TYPE = 'HAUNT_DISCOVER_V1';
export const ANNOUNCE_TYPE = 'HAUNT_SERVER_ANNOUNCE_V1';

export interface LanDiscoveryOptions {
  httpPort: number | (() => number);
  lanIp: string;
  getMetadata?: () => Record<string, unknown>;
  udpPort?: number;
  multicastGroup?: string;
  enableMulticast?: boolean;
  beaconIntervalMs?: number;
  bindAddress?: string;
}

export interface LanDiscoveryBeacon {
  start: () => Promise<{ port: number }>;
  stop: () => Promise<void>;
  getPort: () => number;
}

function isDiscoverProbe(msg: Buffer): boolean {
  const text = msg.toString('utf8').trim();
  if (text === DISCOVER_PROBE_TYPE) return true;
  if (!text.startsWith('{') || text.length > 512) return false;
  try {
    const parsed = JSON.parse(text) as { type?: unknown };
    return parsed && parsed.type === DISCOVER_PROBE_TYPE;
  } catch {
    return false;
  }
}

export function createLanDiscoveryBeacon(options: LanDiscoveryOptions): LanDiscoveryBeacon {
  const udpPort = options.udpPort ?? DEFAULT_DISCOVERY_PORT;
  const multicastGroup = options.multicastGroup ?? DEFAULT_MULTICAST_GROUP;
  const enableMulticast = options.enableMulticast !== false;
  const beaconIntervalMs = options.beaconIntervalMs ?? 0;
  const bindAddress = options.bindAddress ?? '0.0.0.0';

  let socket: dgram.Socket | null = null;
  let timer: NodeJS.Timeout | null = null;
  let boundPort = udpPort;

  function buildAnnouncement(): Buffer {
    const port = typeof options.httpPort === 'function' ? options.httpPort() : options.httpPort;
    const rawMeta = options.getMetadata ? options.getMetadata() : {};
    const safeMeta: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(rawMeta)) {
      if (/secret|token|password|key/i.test(k)) continue;
      safeMeta[k] = v;
    }
    return Buffer.from(
      JSON.stringify({
        type: ANNOUNCE_TYPE,
        service: 'haunt-lan-server',
        protocolVersion: 2,
        lanIp: options.lanIp,
        httpPort: port,
        wsPath: '/socket.io/',
        ...safeMeta,
        timestamp: Date.now(),
      }),
      'utf8',
    );
  }

  async function start(): Promise<{ port: number }> {
    if (socket) return { port: boundPort };
    const sock = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    socket = sock;

    sock.on('message', (msg, rinfo) => {
      if (!isDiscoverProbe(msg)) return;
      const packet = buildAnnouncement();
      sock.send(packet, rinfo.port, rinfo.address, () => {
        // Ignore transient LAN send errors.
      });
    });

    sock.on('error', () => {
      // Keep the host server alive even if UDP multicast is restricted.
    });

    await new Promise<void>((resolve, reject) => {
      const onErr = (err: Error) => reject(err);
      sock.once('error', onErr);
      sock.bind(udpPort, bindAddress, () => {
        sock.removeListener('error', onErr);
        boundPort = sock.address().port;
        if (enableMulticast) {
          try {
            sock.addMembership(multicastGroup);
            sock.setMulticastTTL(1);
          } catch {
            // Multicast unavailable on loopback-only adapters; unicast probes still work.
          }
        }
        resolve();
      });
    });

    if (beaconIntervalMs > 0) {
      timer = setInterval(() => {
        if (!socket) return;
        const packet = buildAnnouncement();
        socket.send(packet, boundPort, multicastGroup, () => {});
      }, beaconIntervalMs);
      timer.unref();
    }

    return { port: boundPort };
  }

  async function stop(): Promise<void> {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
    const active = socket;
    socket = null;
    if (!active) return;
    await new Promise<void>((resolve) => {
      active.close(() => resolve());
    });
  }

  return {
    start,
    stop,
    getPort: () => boundPort,
  };
}
