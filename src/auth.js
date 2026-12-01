import fs from 'node:fs';
import crypto from 'node:crypto';
import { SERVER_CONFIG } from './config.js';
import { atomicWriteFileSync, ensureDirSync, HttpError } from './utils.js';

function hashPassword(password, salt) {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function verifyPassword(password, salt, expectedHashHex) {
  const actualBuf = Buffer.from(hashPassword(password, salt), 'hex');
  const expectedBuf = Buffer.from(expectedHashHex, 'hex');
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

export function extractBearerToken(req) {
  const authHeader = req.headers?.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  try {
    const url = new URL(req.url || '/', 'http://localhost');
    const tokenParam = url.searchParams.get('token');
    if (tokenParam) return tokenParam.trim();
  } catch {
    // Ignore malformed URL
  }
  return null;
}

export function createAuthManager(paths) {
  ensureDirSync(paths.dataDir);

  let state = null;

  function loadOrInit() {
    if (fs.existsSync(paths.adminFile)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(paths.adminFile, 'utf8'));
        if (parsed && typeof parsed.secret === 'string' && parsed.users && typeof parsed.users === 'object') {
          state = parsed;
          return;
        }
      } catch {
        // Re-initialize if file is corrupted
      }
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const username = SERVER_CONFIG.DEFAULT_ADMIN_USERNAME;
    const password = SERVER_CONFIG.DEFAULT_ADMIN_PASSWORD;
    state = {
      version: 1,
      secret: crypto.randomBytes(32).toString('hex'),
      users: {
        [username]: {
          username,
          salt,
          hash: hashPassword(password, salt),
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        }
      }
    };
    persist();
  }

  function persist() {
    atomicWriteFileSync(paths.adminFile, JSON.stringify(state, null, 2));
  }

  function signPayload(payloadObj) {
    const payloadB64 = Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64url');
    const sigB64 = crypto
      .createHmac('sha256', state.secret)
      .update(payloadB64)
      .digest('base64url');
    return `${payloadB64}.${sigB64}`;
  }

  loadOrInit();

  return {
    login(username, password) {
      if (typeof username !== 'string' || typeof password !== 'string') return null;
      const cleanUser = username.trim();
      const user = state.users[cleanUser];
      if (!user) return null;
      if (!verifyPassword(password, user.salt, user.hash)) return null;

      const now = Date.now();
      const expiresAt = now + SERVER_CONFIG.TOKEN_TTL_MS;
      const token = signPayload({
        sub: user.username,
        role: 'admin',
        iat: now,
        exp: expiresAt
      });

      return {
        token,
        username: user.username,
        expiresAt: new Date(expiresAt).toISOString()
      };
    },

    verifyToken(token) {
      if (!token || typeof token !== 'string') return null;
      const parts = token.split('.');
      if (parts.length !== 2) return null;
      const [payloadB64, sigB64] = parts;
      if (!payloadB64 || !sigB64) return null;

      const expectedSig = crypto
        .createHmac('sha256', state.secret)
        .update(payloadB64)
        .digest('base64url');

      const sigBuf = Buffer.from(sigB64, 'utf8');
      const expectedBuf = Buffer.from(expectedSig, 'utf8');
      if (sigBuf.length !== expectedBuf.length) return null;
      if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

      try {
        const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
        if (!payload || typeof payload.sub !== 'string' || typeof payload.exp !== 'number') {
          return null;
        }
        if (payload.exp <= Date.now()) return null;
        if (!state.users[payload.sub]) return null;
        return { username: payload.sub, role: 'admin' };
      } catch {
        return null;
      }
    },

    changePassword(username, oldPassword, newPassword) {
      const user = state.users[username];
      if (!user) throw new HttpError(404, '管理员账号不存在');
      if (typeof oldPassword !== 'string' || !verifyPassword(oldPassword, user.salt, user.hash)) {
        throw new HttpError(400, '原密码不正确');
      }
      if (typeof newPassword !== 'string' || newPassword.trim().length < 4) {
        throw new HttpError(400, '新密码长度至少为 4 位');
      }
      const newSalt = crypto.randomBytes(16).toString('hex');
      user.salt = newSalt;
      user.hash = hashPassword(newPassword, newSalt);
      user.updatedAt = new Date().toISOString();
      persist();
      return { username: user.username, updatedAt: user.updatedAt };
    }
  };
}
