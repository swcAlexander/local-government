import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'crypto';
import mongoose from 'mongoose';
import { generateSecret, generateURI, verify } from 'otplib';
import QRCode from 'qrcode';
import connectMongoDB from '@/libs/mongodb';
import User from '@/libs/models/user';

const SETUP_LIFETIME = 10 * 60 * 1000;
const ATTEMPT_WINDOW = 5 * 60 * 1000;
const MAX_ATTEMPTS = 5;

export async function connectAuthDB() {
  await connectMongoDB();
  if (mongoose.connection.readyState !== 1) throw new Error('Authentication database unavailable');
}

function encryptionKey() {
  const value = process.env.TWO_FACTOR_ENCRYPTION_KEY;
  if (!value || !/^[A-Za-z0-9+/]{43}=$/.test(value)) {
    throw new Error('TWO_FACTOR_ENCRYPTION_KEY must be a base64-encoded 32-byte key');
  }
  const key = Buffer.from(value, 'base64');
  if (key.length !== 32 || key.toString('base64') !== value) {
    throw new Error('TWO_FACTOR_ENCRYPTION_KEY must be a base64-encoded 32-byte key');
  }
  return key;
}

function seal(value: string) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), nonce);
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return [nonce, cipher.getAuthTag(), encrypted].map((part) => part.toString('base64url')).join('.');
}

function unseal(value: string) {
  const parts = value.split('.');
  if (parts.length !== 3 || parts.some((part) => !/^[A-Za-z0-9_-]+$/.test(part))) {
    throw new Error('Invalid encrypted two-factor data');
  }
  const [nonce, tag, encrypted] = parts.map((part) => Buffer.from(part, 'base64url'));
  if (nonce.length !== 12 || tag.length !== 16) throw new Error('Invalid encrypted two-factor data');
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), nonce);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
}

const recoveryHash = (code: string) => createHash('sha256').update(code).digest('hex');

async function reserveAttempt(userId: string) {
  const now = new Date();
  const cutoff = new Date(now.getTime() - ATTEMPT_WINDOW);
  const reset = await User.findOneAndUpdate(
    { _id: userId, $or: [{ twoFactorAttemptWindow: { $lte: cutoff } }, { twoFactorAttemptWindow: { $exists: false } }] },
    { $set: { twoFactorAttemptWindow: now, twoFactorAttempts: 1 } },
    { new: true }
  );
  if (reset) return true;
  const incremented = await User.findOneAndUpdate(
    { _id: userId, twoFactorAttemptWindow: { $gt: cutoff }, twoFactorAttempts: { $lt: MAX_ATTEMPTS } },
    { $inc: { twoFactorAttempts: 1 } },
    { new: true }
  );
  return Boolean(incremented);
}

export async function createTwoFactorSetup(userId: string, sessionId: string, email: string) {
  const secret = generateSecret();
  const setup = seal(JSON.stringify({ secret, userId, sessionId, expires: Date.now() + SETUP_LIFETIME }));
  const uri = generateURI({ issuer: 'Local Government', label: email, secret });
  return { setup, secret, qrCode: await QRCode.toDataURL(uri) };
}

export async function enableTwoFactor(userId: string, sessionId: string, authVersion: number, setup: string, code: string) {
  encryptionKey();
  if (!(await reserveAttempt(userId))) return null;
  let data: unknown;
  try {
    data = JSON.parse(unseal(setup));
  } catch {
    return null;
  }
  if (!data || typeof data !== 'object') return null;
  const payload = data as Record<string, unknown>;
  if (payload.userId !== userId || payload.sessionId !== sessionId ||
      typeof payload.expires !== 'number' || payload.expires <= Date.now() ||
      typeof payload.secret !== 'string' || !/^\d{6}$/.test(code)) return null;
  const result = await verify({ secret: payload.secret, token: code, epochTolerance: 30 });
  if (!result.valid || !('timeStep' in result)) return null;
  const codes = Array.from({ length: 10 }, () => randomBytes(10).toString('hex').toUpperCase());
  const updated = await User.findOneAndUpdate(
    {
      _id: userId,
      $and: [
        { $or: [{ authVersion }, ...(authVersion === 0 ? [{ authVersion: { $exists: false } }] : [])] },
        { $or: [{ twoFactorEnabled: false }, { twoFactorEnabled: { $exists: false } }] },
      ],
    },
    {
      $set: {
        twoFactorEnabled: true,
        twoFactorSecret: seal(payload.secret),
        twoFactorLastStep: result.timeStep,
        twoFactorRecoveryCodes: codes.map(recoveryHash),
      },
      $inc: { authVersion: 1 },
    },
    { new: true }
  );
  return updated ? codes : null;
}

export async function verifyTwoFactor(userId: string, authVersion: number, input: string, disable = false) {
  if (input.length > 64) return false;
  if (!(await reserveAttempt(userId))) return false;
  const user = await User.findById(userId)
    .select('+twoFactorSecret +twoFactorLastStep +twoFactorRecoveryCodes')
    .lean<{ twoFactorEnabled?: boolean; authVersion?: number; twoFactorSecret?: string } | null>();
  if (!user || !user.twoFactorEnabled || user.authVersion !== authVersion || !user.twoFactorSecret) return false;
  const code = input.replace(/[\s-]/g, '').toUpperCase();
  let condition: Record<string, unknown>;
  let change: Record<string, unknown>;
  if (/^\d{6}$/.test(code)) {
    const result = await verify({ secret: unseal(user.twoFactorSecret), token: code, epochTolerance: 30 });
    if (!result.valid || !('timeStep' in result)) return false;
    condition = { twoFactorLastStep: { $lt: result.timeStep } };
    change = { $set: { twoFactorLastStep: result.timeStep } };
  } else if (/^[A-F0-9]{20}$/.test(code)) {
    const hash = recoveryHash(code);
    condition = { twoFactorRecoveryCodes: hash };
    change = { $pull: { twoFactorRecoveryCodes: hash } };
  } else {
    return false;
  }
  if (disable) {
    change = {
      $set: { twoFactorEnabled: false },
      $unset: { twoFactorSecret: 1, twoFactorLastStep: 1, twoFactorRecoveryCodes: 1 },
      $inc: { authVersion: 1 },
    };
  }
  const updated = await User.findOneAndUpdate(
    { _id: userId, authVersion, twoFactorEnabled: true, twoFactorSecret: user.twoFactorSecret, ...condition },
    change,
    { new: true }
  );
  return Boolean(updated);
}
