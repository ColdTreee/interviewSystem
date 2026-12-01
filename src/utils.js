import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export function ensureDirSync(dirPath) {
  fs.mkdirSync(dirPath, { recursive: true });
}

/**
 * Atomically write text content to disk using a unique temp file + rename.
 * Falls back gracefully if Windows antivirus/locks transiently return EPERM/EBUSY.
 */
export function atomicWriteFileSync(filePath, content) {
  ensureDirSync(path.dirname(filePath));
  const suffix = `${process.pid}.${Date.now()}.${crypto.randomBytes(4).toString('hex')}`;
  const tmpPath = `${filePath}.${suffix}.tmp`;
  fs.writeFileSync(tmpPath, content, 'utf8');
  try {
    fs.renameSync(tmpPath, filePath);
  } catch (err) {
    if (err && (err.code === 'EPERM' || err.code === 'EBUSY' || err.code === 'EACCES')) {
      fs.writeFileSync(filePath, content, 'utf8');
      try {
        fs.unlinkSync(tmpPath);
      } catch {
        // Ignore temp cleanup failure
      }
      return;
    }
    try {
      fs.unlinkSync(tmpPath);
    } catch {
      // Ignore temp cleanup failure
    }
    throw err;
  }
}

export function generateId(prefix = 'id') {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

export function round1(num) {
  return Math.round(num * 10) / 10;
}

export function clampScore(val) {
  const n = Number(val);
  if (!Number.isFinite(n)) return 0;
  if (n < 0) return 0;
  if (n > 100) return 100;
  return round1(n);
}

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
