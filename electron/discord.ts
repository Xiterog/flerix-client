import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

/**
 * Discord rich presence over Discord's local IPC socket. There is no public
 * HTTP API for presence: the desktop Discord client exposes the `discord-ipc-N`
 * named pipe and accepts SET_ACTIVITY frames. Discord may start after this
 * launcher, so a timer keeps trying until the pipe appears.
 */

export interface PresenceActivity {
  details: string;
  state: string;
  startedAt: number;
}

const OP_HANDSHAKE = 0;
const OP_FRAME = 1;
const RETRY_MS = 15000;

let clientId: string | null = null;
let activity: PresenceActivity | null = null;
let socket: net.Socket | null = null;
let ready = false;
let connecting = false;
let retryTimer: NodeJS.Timeout | null = null;

function pipeCandidates(): string[] {
  if (process.platform === 'win32') {
    return Array.from({ length: 10 }, (_, index) => `\\\\?\\pipe\\discord-ipc-${index}`);
  }
  const base = process.env.XDG_RUNTIME_DIR || process.env.TMPDIR || os.tmpdir();
  return Array.from({ length: 10 }, (_, index) => path.join(base, `discord-ipc-${index}`));
}

function encode(op: number, payload: unknown): Buffer {
  const json = Buffer.from(JSON.stringify(payload), 'utf8');
  const frame = Buffer.alloc(json.length + 8);
  frame.writeInt32LE(op, 0);
  frame.writeInt32LE(json.length, 4);
  json.copy(frame, 8);
  return frame;
}

function push(): void {
  if (!socket || !ready) return;
  const frame = {
    cmd: 'SET_ACTIVITY',
    nonce: Math.random().toString(36).slice(2),
    args: {
      pid: process.pid,
      activity: activity
        ? {
            details: activity.details,
            state: activity.state,
            timestamps: { start: activity.startedAt },
            assets: { large_text: 'FLERIX CLIENT' },
          }
        : null,
    },
  };
  try {
    socket.write(encode(OP_FRAME, frame));
  } catch {
    ready = false;
    socket = null;
  }
}

function attach(pipe: string): Promise<boolean> {
  return new Promise((resolve) => {
    const sock = net.createConnection(pipe);
    const failed = () => {
      sock.destroy();
      resolve(false);
    };
    sock.once('error', failed);
    sock.once('connect', () => {
      sock.removeListener('error', failed);
      sock.on('error', () => {
        ready = false;
        socket = null;
      });
      sock.on('close', () => {
        ready = false;
        socket = null;
      });
      sock.on('data', () => undefined);
      socket = sock;
      sock.write(encode(OP_HANDSHAKE, { v: 1, client_id: clientId }));
      ready = true;
      push();
      resolve(true);
    });
  });
}

async function connect(): Promise<void> {
  if (connecting || !clientId || ready) return;
  connecting = true;
  for (const pipe of pipeCandidates()) {
    if (await attach(pipe)) {
      connecting = false;
      return;
    }
  }
  connecting = false;
}

function ensureRetry(): void {
  if (retryTimer) return;
  retryTimer = setInterval(() => {
    if (!clientId || !activity || ready) return;
    void connect();
  }, RETRY_MS);
  retryTimer.unref();
}

function stopRetry(): void {
  if (!retryTimer) return;
  clearInterval(retryTimer);
  retryTimer = null;
}

/** Publishes an activity and keeps retrying while Discord is not running. */
export function setPresence(nextClientId: string, nextActivity: PresenceActivity): void {
  const sameClient = clientId === nextClientId;
  clientId = nextClientId;
  activity = nextActivity;
  ensureRetry();
  if (!sameClient) {
    ready = false;
    socket?.destroy();
    socket = null;
  }
  if (socket && ready) push();
  else void connect();
}

/** Clears presence and stops retrying. */
export function stopPresence(): void {
  if (socket && ready) {
    activity = null;
    push();
  }
  stopRetry();
  socket?.destroy();
  socket = null;
  ready = false;
  clientId = null;
  activity = null;
}
