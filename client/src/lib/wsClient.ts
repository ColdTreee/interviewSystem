import type { WsMessage, WsStatus } from '../types';

export interface ConnectParams {
  room: string;
  role: 'admin' | 'interviewer';
  token?: string | null;
  interviewerId?: string | null;
}

interface RealtimeClientOptions {
  onStatusChange?: (status: WsStatus) => void;
  onMessage?: (msg: WsMessage) => void;
  onLatency?: (rttMs: number) => void;
}

export class RealtimeClient {
  private onStatusChange?: (status: WsStatus) => void;
  private onMessage?: (msg: WsMessage) => void;
  private onLatency?: (rttMs: number) => void;

  private ws: WebSocket | null = null;
  private params: ConnectParams | null = null;
  private closedIntentionally = false;
  private reconnectAttempts = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  public status: WsStatus = 'offline';

  constructor({ onStatusChange, onMessage, onLatency }: RealtimeClientOptions) {
    this.onStatusChange = onStatusChange;
    this.onMessage = onMessage;
    this.onLatency = onLatency;

    document.addEventListener('visibilitychange', this._onVisibilityChange);
    window.addEventListener('online', this._onOnline);
  }

  private _onVisibilityChange = () => {
    if (document.visibilityState === 'visible' && this.params && !this.closedIntentionally) {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
        this.reconnectAttempts = 0;
        this._connectNow();
      } else {
        this._sendPing();
      }
    }
  };

  private _onOnline = () => {
    if (this.params && !this.closedIntentionally) {
      this.reconnectAttempts = 0;
      this._connectNow();
    }
  };

  connect(params: ConnectParams): void {
    this.params = params;
    this.closedIntentionally = false;
    this.reconnectAttempts = 0;
    this._connectNow();
  }

  disconnect(): void {
    this.closedIntentionally = true;
    this.params = null;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    if (this.pingTimer) clearInterval(this.pingTimer);
    if (this.ws) {
      try {
        this.ws.close(1000, 'Client disconnect');
      } catch {
        // ignore
      }
      this.ws = null;
    }
    this._setStatus('offline');
  }

  destroy(): void {
    this.disconnect();
    document.removeEventListener('visibilitychange', this._onVisibilityChange);
    window.removeEventListener('online', this._onOnline);
  }

  send(payload: Record<string, unknown>): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return false;
    }
    this.ws.send(JSON.stringify(payload));
    return true;
  }

  private _setStatus(status: WsStatus): void {
    this.status = status;
    this.onStatusChange?.(status);
  }

  private _connectNow(): void {
    if (!this.params || this.closedIntentionally) return;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    if (this.pingTimer) clearInterval(this.pingTimer);

    if (this.ws) {
      try {
        this.ws.onopen = null;
        this.ws.onmessage = null;
        this.ws.onclose = null;
        this.ws.onerror = null;
        this.ws.close();
      } catch {
        // ignore
      }
    }

    this._setStatus('connecting');

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const qs = new URLSearchParams();
    qs.set('room', this.params.room);
    qs.set('role', this.params.role || 'interviewer');
    if (this.params.token) qs.set('token', this.params.token);
    if (this.params.interviewerId) qs.set('interviewerId', this.params.interviewerId);

    const url = `${proto}//${window.location.host}/ws?${qs.toString()}`;
    const ws = new WebSocket(url);
    this.ws = ws;

    ws.onopen = () => {
      this.reconnectAttempts = 0;
      this._setStatus('connected');
      this._sendPing();
      this.pingTimer = setInterval(() => this._sendPing(), 5000);
    };

    ws.onmessage = (event) => {
      let msg: WsMessage;
      try {
        msg = JSON.parse(event.data);
      } catch {
        return;
      }
      if (msg.type === 'pong_rtt' && typeof (msg as any).ts === 'number') {
        const rtt = Math.max(1, Math.round(performance.now() - (msg as any).ts));
        this.onLatency?.(rtt);
        return;
      }
      this.onMessage?.(msg);
    };

    ws.onerror = () => {
      // onclose handles reconnect
    };

    ws.onclose = (ev) => {
      if (this.pingTimer) clearInterval(this.pingTimer);
      if (this.closedIntentionally) {
        this._setStatus('offline');
        return;
      }
      if (ev.code === 1008) {
        this._setStatus('offline');
        return;
      }
      this._setStatus('connecting');
      const delay = Math.min(8000, 600 * Math.pow(1.6, this.reconnectAttempts));
      this.reconnectAttempts += 1;
      this.reconnectTimer = setTimeout(() => this._connectNow(), delay);
    };
  }

  private _sendPing(): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.send({ type: 'ping_rtt', ts: performance.now() });
    }
  }
}
