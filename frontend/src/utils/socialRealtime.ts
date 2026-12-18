export type SocialRealtimeEventType =
  | 'CONNECTED'
  | 'CHAT_DM'
  | 'CHAT_ROOM'
  | 'NOTIFICATION'
  | 'FRIEND_UPDATE'
  | 'WALLET_UPDATED';

export interface SocialRealtimeEvent {
  type: SocialRealtimeEventType;
  data: Record<string, any>;
}

type Listener = (event: SocialRealtimeEvent) => void;

const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api/v1';

const listeners = new Set<Listener>();
let activeController: AbortController | null = null;
let reconnectTimer: number | null = null;
let connected = false;
let backoffMs = 2000;
let onlineBound = false;

function getToken(): string | null {
  return localStorage.getItem('token') || sessionStorage.getItem('token');
}

export function isSocialRealtimeConnected(): boolean {
  return connected;
}

function dispatchEvent(type: string, rawData: string) {
  let data: Record<string, any> = {};
  if (rawData) {
    try {
      data = JSON.parse(rawData);
    } catch {
      data = { raw: rawData };
    }
  }
  const evt: SocialRealtimeEvent = {
    type: type as SocialRealtimeEventType,
    data,
  };
  for (const fn of listeners) {
    try {
      fn(evt);
    } catch {
      // Cô lập lỗi từng listener
    }
  }
}

function scheduleReconnect() {
  if (listeners.size === 0 || reconnectTimer !== null) return;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  const jitter = Math.floor(Math.random() * 600);
  const delay = Math.min(backoffMs, 15000) + jitter;
  backoffMs = Math.min(backoffMs * 2, 15000);
  reconnectTimer = window.setTimeout(() => {
    reconnectTimer = null;
    connectStream();
  }, delay);
}

async function connectStream() {
  if (listeners.size === 0 || activeController) return;
  const token = getToken();
  if (!token) return;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;

  const controller = new AbortController();
  activeController = controller;
  let stopReconnect = false;

  try {
    const res = await fetch(`${API_BASE}/social/events/stream`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'text/event-stream',
      },
      cache: 'no-store',
      signal: controller.signal,
    });

    if (res.status === 401 || res.status === 403) {
      stopReconnect = true;
      return;
    }
    if (!res.ok || !res.body) {
      if (res.status === 401 || res.status === 403) {
        activeController = null;
        connected = false;
        return;
      }
      throw new Error(`SSE status ${res.status}`);
    }

    connected = true;
    backoffMs = 2000;

    const reader = res.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';
    let currentEvent = 'message';
    let currentDataLines: string[] = [];

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        if (line === '') {
          if (currentDataLines.length > 0) {
            dispatchEvent(currentEvent, currentDataLines.join('\n'));
          }
          currentEvent = 'message';
          currentDataLines = [];
        } else if (line.startsWith(':')) {
          // keepalive comment
        } else if (line.startsWith('event:')) {
          currentEvent = line.slice(6).trim();
        } else if (line.startsWith('data:')) {
          currentDataLines.push(line.slice(5).trim());
        }
      }
    }
  } catch {
    // Tự kết nối lại khi mạng khôi phục hoặc server restart
  } finally {
    if (activeController === controller) {
      activeController = null;
      connected = false;
      if (!stopReconnect) {
        scheduleReconnect();
      }
    }
  }
}

function handleOnline() {
  backoffMs = 2000;
  if (reconnectTimer !== null) {
    window.clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  connectStream();
}

export function subscribeSocialEvents(listener: Listener): () => void {
  listeners.add(listener);
  if (!onlineBound && typeof window !== 'undefined') {
    window.addEventListener('online', handleOnline);
    onlineBound = true;
  }
  connectStream();

  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      if (activeController) {
        activeController.abort();
        activeController = null;
      }
      connected = false;
    }
  };
}
