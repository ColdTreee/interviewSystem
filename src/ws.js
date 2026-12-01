import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';

const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const MAX_PAYLOAD_BYTES = 1024 * 1024; // 1 MB

function encodeFrame(opcode, payloadBuffer = Buffer.alloc(0)) {
  const len = payloadBuffer.length;
  let header;

  if (len < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = len;
  } else if (len <= 0xffff) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }

  return Buffer.concat([header, payloadBuffer]);
}

class WsConnection extends EventEmitter {
  constructor(socket) {
    super();
    this.socket = socket;
    this.buffer = Buffer.alloc(0);
    this.fragments = [];
    this.fragmentOpcode = null;
    this.closed = false;
    this.isAlive = true;

    this.socket.setNoDelay(true);

    this.socket.on('data', (chunk) => {
      this._onData(chunk);
    });

    this.socket.on('error', () => {
      this._cleanup(1006, '');
    });

    this.socket.on('close', () => {
      this._cleanup(1000, '');
    });
  }

  get isOpen() {
    return !this.closed && !this.socket.destroyed && this.socket.writable;
  }

  sendText(text) {
    if (!this.isOpen) return false;
    try {
      const payload = Buffer.from(String(text), 'utf8');
      this.socket.write(encodeFrame(0x1, payload));
      return true;
    } catch {
      return false;
    }
  }

  sendJson(data) {
    return this.sendText(JSON.stringify(data));
  }

  ping(payload = Buffer.alloc(0)) {
    if (!this.isOpen) return false;
    try {
      this.socket.write(encodeFrame(0x9, payload));
      return true;
    } catch {
      return false;
    }
  }

  close(code = 1000, reason = '') {
    if (this.closed) return;
    this.closed = true;
    try {
      const reasonBuf = Buffer.from(reason, 'utf8');
      const payload = Buffer.alloc(2 + reasonBuf.length);
      payload.writeUInt16BE(code, 0);
      reasonBuf.copy(payload, 2);
      if (!this.socket.destroyed && this.socket.writable) {
        this.socket.end(encodeFrame(0x8, payload));
      }
    } catch {
      // Ignore write error on close
    }
    setTimeout(() => {
      if (!this.socket.destroyed) {
        this.socket.destroy();
      }
    }, 50).unref();
    this.emit('close', code, reason);
  }

  _cleanup(code, reason) {
    if (this.closed) return;
    this.closed = true;
    this.emit('close', code, reason);
  }

  _onData(chunk) {
    this.buffer = this.buffer.length === 0 ? chunk : Buffer.concat([this.buffer, chunk]);

    while (this.buffer.length >= 2) {
      const b0 = this.buffer[0];
      const b1 = this.buffer[1];
      const fin = (b0 & 0x80) !== 0;
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let payloadLen = b1 & 0x7f;
      let offset = 2;

      if (payloadLen === 126) {
        if (this.buffer.length < offset + 2) return;
        payloadLen = this.buffer.readUInt16BE(offset);
        offset += 2;
      } else if (payloadLen === 127) {
        if (this.buffer.length < offset + 8) return;
        const bigLen = this.buffer.readBigUInt64BE(offset);
        if (bigLen > BigInt(MAX_PAYLOAD_BYTES)) {
          this.close(1009, 'Payload too large');
          return;
        }
        payloadLen = Number(bigLen);
        offset += 8;
      }

      if (payloadLen > MAX_PAYLOAD_BYTES) {
        this.close(1009, 'Payload too large');
        return;
      }

      const maskLen = masked ? 4 : 0;
      if (this.buffer.length < offset + maskLen + payloadLen) {
        return;
      }

      let maskKey = null;
      if (masked) {
        maskKey = this.buffer.subarray(offset, offset + 4);
        offset += 4;
      }

      const rawPayload = this.buffer.subarray(offset, offset + payloadLen);
      this.buffer = this.buffer.subarray(offset + payloadLen);

      let payload;
      if (masked && maskKey) {
        payload = Buffer.allocUnsafe(payloadLen);
        for (let i = 0; i < payloadLen; i++) {
          payload[i] = rawPayload[i] ^ maskKey[i & 3];
        }
      } else {
        payload = Buffer.from(rawPayload);
      }

      this._handleFrame(fin, opcode, payload);
      if (this.closed) return;
    }
  }

  _handleFrame(fin, opcode, payload) {
    this.isAlive = true;

    // Control frames
    if (opcode === 0x8) {
      let closeCode = 1000;
      let reason = '';
      if (payload.length >= 2) {
        closeCode = payload.readUInt16BE(0);
        reason = payload.subarray(2).toString('utf8');
      }
      this.close(closeCode, reason);
      return;
    }

    if (opcode === 0x9) {
      // Ping -> Pong
      if (this.isOpen) {
        try {
          this.socket.write(encodeFrame(0xA, payload));
        } catch {
          // Ignore
        }
      }
      return;
    }

    if (opcode === 0xA) {
      // Pong
      this.isAlive = true;
      return;
    }

    // Data frames
    if (opcode === 0x1 || opcode === 0x2) {
      if (fin) {
        if (opcode === 0x1) {
          this.emit('message', payload.toString('utf8'));
        }
      } else {
        this.fragmentOpcode = opcode;
        this.fragments = [payload];
      }
      return;
    }

    if (opcode === 0x0 && this.fragmentOpcode !== null) {
      this.fragments.push(payload);
      const totalBytes = this.fragments.reduce((sum, b) => sum + b.length, 0);
      if (totalBytes > MAX_PAYLOAD_BYTES) {
        this.fragments = [];
        this.fragmentOpcode = null;
        this.close(1009, 'Fragmented payload too large');
        return;
      }
      if (fin) {
        const full = Buffer.concat(this.fragments);
        const op = this.fragmentOpcode;
        this.fragments = [];
        this.fragmentOpcode = null;
        if (op === 0x1) {
          this.emit('message', full.toString('utf8'));
        }
      }
    }
  }
}

export function attachWebSocketServer(httpServer, { path = '/ws', onConnection } = {}) {
  const clients = new Set();

  httpServer.on('upgrade', (req, socket) => {
    let url;
    try {
      url = new URL(req.url || '/', 'http://localhost');
    } catch {
      socket.destroy();
      return;
    }

    if (url.pathname !== path) {
      socket.write('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }

    const upgrade = String(req.headers['upgrade'] || '').toLowerCase();
    const key = req.headers['sec-websocket-key'];
    if (upgrade !== 'websocket' || typeof key !== 'string' || !key) {
      socket.write('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }

    const accept = crypto
      .createHash('sha1')
      .update(key.trim() + WS_GUID)
      .digest('base64');

    const headers = [
      'HTTP/1.1 101 Switching Protocols',
      'Upgrade: websocket',
      'Connection: Upgrade',
      `Sec-WebSocket-Accept: ${accept}`,
      '\r\n'
    ].join('\r\n');

    socket.write(headers);

    const ws = new WsConnection(socket);
    clients.add(ws);
    ws.on('close', () => {
      clients.delete(ws);
    });

    if (typeof onConnection === 'function') {
      onConnection(ws, req, url);
    }
  });

  const heartbeat = setInterval(() => {
    for (const ws of clients) {
      if (!ws.isAlive) {
        ws.close(1001, 'Heartbeat timeout');
        clients.delete(ws);
        continue;
      }
      ws.isAlive = false;
      ws.ping();
    }
  }, 25000);
  heartbeat.unref();

  httpServer.on('close', () => {
    clearInterval(heartbeat);
    for (const ws of clients) {
      ws.close(1001, 'Server shutting down');
    }
    clients.clear();
  });

  return {
    clients
  };
}
