// Barkada Snowball Fight - message relay for rooms.
// Practice uses a local loopback. Games with friends send small JSON messages through a free public MQTT relay
// (no account needed). Messages hold only game data: room code, player name, scores, hits.

const RELAYS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'];
const TOPIC = (code) => `barkadasnow/v1/${code}`;

export function loopback() {
  let cb = () => {};
  return {
    publish: (m) => queueMicrotask(() => cb(JSON.parse(JSON.stringify(m)))),
    onMessage: (f) => (cb = f),
    close() {},
  };
}

// Two tabs of the same browser (used by the automated tests): messages go through a BroadcastChannel.
export function tabs(code) {
  const ch = new BroadcastChannel(`barkadasnow-${code}`);
  let cb = () => {};
  ch.onmessage = (e) => cb(e.data);
  return { publish: (m) => ch.postMessage(m), onMessage: (f) => (cb = f), close: () => ch.close() };
}

// Connects to the first relay that answers. Resolves to a transport, or rejects after trying all relays.
export async function relay(code, pid, onStatus = () => {}) {
  if (!window.mqtt) throw new Error('Relay library did not load');
  let lastErr;
  for (const url of RELAYS) {
    try {
      onStatus('connecting');
      const client = await connect(url, pid);
      onStatus('online');
      let cb = () => {};
      client.on('message', (_t, buf) => {
        try { cb(JSON.parse(buf.toString())); } catch {}
      });
      client.on('offline', () => onStatus('offline'));
      client.on('reconnect', () => onStatus('connecting'));
      client.on('connect', () => onStatus('online'));
      await new Promise((res, rej) => client.subscribe(TOPIC(code), { qos: 0 }, (e) => (e ? rej(e) : res())));
      return {
        publish: (m) => client.publish(TOPIC(code), JSON.stringify(m), { qos: 0 }),
        onMessage: (f) => (cb = f),
        close: () => client.end(false), // send what is still waiting (the goodbye) before closing
      };
    } catch (e) {
      lastErr = new Error(`${url}: ${(e && e.message) || e}`);
      console.warn(lastErr);
    }
  }
  onStatus('offline');
  throw lastErr || new Error('No relay answered');
}

function connect(url, pid) {
  return new Promise((resolve, reject) => {
    const client = window.mqtt.connect(url, {
      clientId: `bs_${pid}_${Math.random().toString(36).slice(2, 7)}`,
      clean: true,
      connectTimeout: 7000,
      reconnectPeriod: 2000,
      keepalive: 30,
    });
    const timer = setTimeout(() => { client.end(true); reject(new Error('timeout')); }, 8000);
    client.once('connect', () => { clearTimeout(timer); resolve(client); });
    client.once('error', (e) => { clearTimeout(timer); client.end(true); reject(e); });
  });
}
