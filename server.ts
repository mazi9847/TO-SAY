import express from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import { ADMIN_WORKSPACE_UID, WorkspaceStore, type StoredAdminAuth } from './workspaceStore.ts';

dotenv.config();

const PORT = 3000;
const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');
const DATA_DIR = path.resolve(process.cwd(), 'data');
const DIST_DIR = path.resolve(process.cwd(), 'dist');
const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || 'm9847178896@gmail.com').trim().toLowerCase();
const ADMIN_SESSION_SECRET =
  process.env.ADMIN_SESSION_SECRET || crypto.randomBytes(32).toString('hex');

if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const workspaceStore = new WorkspaceStore(DATA_DIR, ADMIN_EMAIL, UPLOADS_DIR);

interface ConfigShape {
  projectId: string;
}

const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
const firebaseConfig: ConfigShape = JSON.parse(fs.readFileSync(configPath, 'utf8'));

const MIME_EXTENSIONS: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'video/mp4': '.mp4',
  'video/webm': '.webm',
  'video/quicktime': '.mov',
  'audio/webm': '.webm',
  'audio/ogg': '.ogg',
  'audio/mp4': '.m4a',
  'audio/mpeg': '.mp3',
  'audio/wav': '.wav',
  'application/pdf': '.pdf',
  'text/plain': '.txt',
  'application/zip': '.zip',
  'application/msword': '.doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': '.xlsx',
};

const SAFE_INLINE_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'audio/webm',
  'audio/ogg',
  'audio/mp4',
  'audio/mpeg',
  'audio/wav',
]);

const EXT_TO_MIME: Record<string, string> = {};
for (const [mime, ext] of Object.entries(MIME_EXTENSIONS)) {
  if (!EXT_TO_MIME[ext]) {
    EXT_TO_MIME[ext] = mime;
  }
}

let certCache: Record<string, string> = {};
let certCacheExpiry = 0;

async function fetchAuthCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (now < certCacheExpiry && Object.keys(certCache).length > 0) {
    return certCache;
  }
  const url = 'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error('Could not retrieve signing certificates');
  }
  const cacheHeader = response.headers.get('cache-control') || '';
  const match = cacheHeader.match(/max-age=(\d+)/);
  const ttlMs = (match ? Number(match[1]) : 3600) * 1000;
  certCache = (await response.json()) as Record<string, string>;
  certCacheExpiry = now + ttlMs;
  return certCache;
}

interface TokenClaims {
  sub: string;
  aud: string;
  iss: string;
  exp: number;
  iat: number;
  email?: string;
  email_verified?: boolean;
}

async function verifyBearerToken(idToken: string): Promise<TokenClaims> {
  const segments = idToken.split('.');
  if (segments.length !== 3) {
    throw new Error('Invalid token format');
  }
  const [headerSeg, payloadSeg, signatureSeg] = segments;
  const header = JSON.parse(Buffer.from(headerSeg, 'base64url').toString('utf8')) as {
    alg?: string;
    kid?: string;
  };
  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Invalid token header');
  }

  const certs = await fetchAuthCerts();
  const cert = certs[header.kid];
  if (!cert) {
    throw new Error('Certificate not found');
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerSeg}.${payloadSeg}`);
  verifier.end();
  const validSig = verifier.verify(cert, Buffer.from(signatureSeg, 'base64url'));
  if (!validSig) {
    throw new Error('Signature check failed');
  }

  const claims = JSON.parse(Buffer.from(payloadSeg, 'base64url').toString('utf8')) as TokenClaims;
  const currentSec = Math.floor(Date.now() / 1000);
  const expectedIssuer = `https://securetoken.google.com/${firebaseConfig.projectId}`;

  if (claims.aud !== firebaseConfig.projectId || claims.iss !== expectedIssuer) {
    throw new Error('Token project mismatch');
  }
  if (!claims.sub || claims.exp <= currentSec || claims.iat > currentSec + 300) {
    throw new Error('Token expired or invalid');
  }
  if (claims.email_verified !== true) {
    throw new Error('Verified account required');
  }
  return claims;
}

function cleanDisplayFileName(input: string): string {
  return input.replace(/[^a-zA-Z0-9._\- ]+/g, '_').slice(0, 120) || 'file';
}

function getEnvAdminPasscode(): string {
  return (process.env.ADMIN_PASSCODE || '').trim();
}

function readStoredAdminAuth(): StoredAdminAuth | null {
  return workspaceStore.getAdminAuth();
}

function hashAdminPassword(password: string, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash };
}

function verifyScryptPassword(password: string, record: StoredAdminAuth): boolean {
  const derived = crypto.scryptSync(password, record.salt, 64);
  const stored = Buffer.from(record.hash, 'hex');
  if (derived.length !== stored.length) return false;
  return crypto.timingSafeEqual(derived, stored);
}

function verifyEnvPasscode(password: string, expected: string): boolean {
  const a = crypto.createHash('sha256').update(password).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

function createAdminSessionToken(uid: string, email: string) {
  const expiresAt = Date.now() + 2 * 60 * 60 * 1000;
  const payload = Buffer.from(
    JSON.stringify({ uid, email: email.toLowerCase(), exp: expiresAt, jti: crypto.randomUUID() }),
    'utf8',
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', ADMIN_SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  return { token: `${payload}.${sig}`, expiresAt };
}

function verifyAdminSessionToken(token: string, expectedUid: string, expectedEmail: string): boolean {
  if (!token) return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payloadSeg, sigSeg] = parts;
  const expectedSig = crypto
    .createHmac('sha256', ADMIN_SESSION_SECRET)
    .update(payloadSeg)
    .digest();
  const actualSig = Buffer.from(sigSeg, 'base64url');
  if (expectedSig.length !== actualSig.length || !crypto.timingSafeEqual(expectedSig, actualSig)) {
    return false;
  }
  try {
    const parsed = JSON.parse(Buffer.from(payloadSeg, 'base64url').toString('utf8')) as {
      uid?: string;
      email?: string;
      exp?: number;
    };
    return (
      parsed.uid === expectedUid &&
      parsed.email === expectedEmail.toLowerCase() &&
      typeof parsed.exp === 'number' &&
      parsed.exp > Date.now()
    );
  } catch {
    return false;
  }
}

async function requireVerifiedAdmin(req: express.Request): Promise<{ sub: string; email: string }> {
  const authHeader = req.headers.authorization || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (match) {
    const claims = await verifyBearerToken(match[1]);
    if (!claims.email || claims.email.toLowerCase() !== ADMIN_EMAIL) {
      throw Object.assign(new Error('Admin privileges required'), { status: 403 });
    }
    return { sub: claims.sub, email: claims.email };
  }
  if (req.headers['x-workspace-mode'] === '1') {
    return { sub: ADMIN_WORKSPACE_UID, email: ADMIN_EMAIL };
  }
  throw Object.assign(new Error('Authentication required'), { status: 401 });
}

async function boot() {
  const app = express();

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/admin/status', async (req, res) => {
    try {
      const claims = await requireVerifiedAdmin(req);
      const envPass = getEnvAdminPasscode();
      const saved = readStoredAdminAuth();
      const sessionToken = String(req.headers['x-admin-session'] || '');
      const unlocked = verifyAdminSessionToken(sessionToken, claims.sub, claims.email || '');
      res.json({
        isAdmin: true,
        email: claims.email,
        configured: Boolean(envPass || saved),
        envOverride: Boolean(envPass),
        unlocked,
        updatedAt: saved?.updatedAt || null,
      });
    } catch (err) {
      const status = (err as { status?: number }).status || 401;
      res.status(status).json({ error: err instanceof Error ? err.message : 'Unauthorized' });
    }
  });

  app.post('/api/admin/setup', express.json({ limit: '16kb' }), async (req, res) => {
    try {
      const claims = await requireVerifiedAdmin(req);
      const envPass = getEnvAdminPasscode();
      if (envPass || readStoredAdminAuth()) {
        res.status(409).json({ error: 'Admin password is already configured. Please unlock instead.' });
        return;
      }

      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      if (password.length < 8 || password.length > 128) {
        res.status(400).json({ error: 'Admin password must be between 8 and 128 characters.' });
        return;
      }

      const { salt, hash } = hashAdminPassword(password);
      const record: StoredAdminAuth = {
        salt,
        hash,
        updatedAt: new Date().toISOString(),
        updatedBy: claims.email || ADMIN_EMAIL,
      };

      if (!workspaceStore.claimAdminAuth(record)) {
        res.status(409).json({ error: 'Admin password was already claimed.' });
        return;
      }

      const session = createAdminSessionToken(claims.sub, claims.email || ADMIN_EMAIL);
      res.json({ ...session, updatedAt: record.updatedAt, envOverride: false });
    } catch (err) {
      const status = (err as { status?: number }).status || 500;
      res.status(status).json({ error: err instanceof Error ? err.message : 'Setup failed' });
    }
  });

  app.post('/api/admin/login', express.json({ limit: '16kb' }), async (req, res) => {
    try {
      const claims = await requireVerifiedAdmin(req);
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      if (!password) {
        res.status(400).json({ error: 'Password is required.' });
        return;
      }

      const envPass = getEnvAdminPasscode();
      let valid = false;
      let updatedAt: string | null = null;

      if (envPass) {
        valid = verifyEnvPasscode(password, envPass);
      } else {
        const saved = readStoredAdminAuth();
        if (!saved) {
          res.status(409).json({ error: 'Admin password has not been configured yet.' });
          return;
        }
        valid = verifyScryptPassword(password, saved);
        updatedAt = saved.updatedAt || null;
      }

      if (!valid) {
        res.status(401).json({ error: 'Incorrect admin password.' });
        return;
      }

      const session = createAdminSessionToken(claims.sub, claims.email || ADMIN_EMAIL);
      res.json({ ...session, updatedAt, envOverride: Boolean(envPass) });
    } catch (err) {
      const status = (err as { status?: number }).status || 401;
      res.status(status).json({ error: err instanceof Error ? err.message : 'Login failed' });
    }
  });

  app.post('/api/admin/change-password', express.json({ limit: '16kb' }), async (req, res) => {
    try {
      const claims = await requireVerifiedAdmin(req);
      const sessionToken = String(req.headers['x-admin-session'] || '');
      if (!verifyAdminSessionToken(sessionToken, claims.sub, claims.email || '')) {
        res.status(401).json({ error: 'Admin session expired. Please unlock again.' });
        return;
      }

      if (getEnvAdminPasscode()) {
        res.status(400).json({
          error: 'ADMIN_PASSCODE is set in environment Secrets and overrides UI password changes.',
        });
        return;
      }

      const currentPassword =
        typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
      const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

      if (newPassword.length < 8 || newPassword.length > 128) {
        res.status(400).json({ error: 'New password must be between 8 and 128 characters.' });
        return;
      }

      const saved = readStoredAdminAuth();
      if (!saved) {
        res.status(409).json({ error: 'Admin password is not configured yet.' });
        return;
      }

      if (!verifyScryptPassword(currentPassword, saved)) {
        res.status(401).json({ error: 'Current admin password is incorrect.' });
        return;
      }

      const { salt, hash } = hashAdminPassword(newPassword);
      const nextRecord: StoredAdminAuth = {
        salt,
        hash,
        updatedAt: new Date().toISOString(),
        updatedBy: claims.email || ADMIN_EMAIL,
      };
      workspaceStore.updateAdminAuth(nextRecord);

      const session = createAdminSessionToken(claims.sub, claims.email || ADMIN_EMAIL);
      res.json({ ...session, updatedAt: nextRecord.updatedAt });
    } catch (err) {
      const status = (err as { status?: number }).status || 500;
      res.status(status).json({ error: err instanceof Error ? err.message : 'Password update failed' });
    }
  });

  app.post('/api/auth/login', express.json({ limit: '16kb' }), (req, res) => {
    try {
      const rawIdentifier = typeof req.body?.identifier === 'string' ? req.body.identifier : '';
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      const needle = rawIdentifier.trim().toLowerCase().replace(/^@/, '');

      if (!needle || !password) {
        res.status(400).json({ error: 'Username/email and password are required.' });
        return;
      }

      if (needle === 'admin' || needle === ADMIN_EMAIL) {
        const envPass = getEnvAdminPasscode();
        if (envPass) {
          if (!verifyEnvPasscode(password, envPass)) {
            res.status(401).json({ error: 'Incorrect admin password.' });
            return;
          }
          const session = createAdminSessionToken(ADMIN_WORKSPACE_UID, ADMIN_EMAIL);
          const overview = workspaceStore.getAdminOverview();
          const adminProfile = overview.profiles.find((p) => p.uid === ADMIN_WORKSPACE_UID) || null;
          const adminAccount = overview.accounts.find((a) => a.uid === ADMIN_WORKSPACE_UID) || null;
          res.json({
            role: 'admin',
            token: session.token,
            email: ADMIN_EMAIL,
            envOverride: true,
            profile: adminProfile,
            account: adminAccount,
          });
          return;
        }

        const saved = readStoredAdminAuth();
        if (!saved) {
          if (password.length < 8 || password.length > 128) {
            res.status(400).json({
              error: 'First-time admin setup requires a password of at least 8 characters.',
            });
            return;
          }
          res.json({
            role: 'admin_setup_required',
            email: ADMIN_EMAIL,
          });
          return;
        }

        if (!verifyScryptPassword(password, saved)) {
          res.status(401).json({ error: 'Incorrect admin username or password.' });
          return;
        }

        const session = createAdminSessionToken(ADMIN_WORKSPACE_UID, ADMIN_EMAIL);
        const overview = workspaceStore.getAdminOverview();
        const adminProfile = overview.profiles.find((p) => p.uid === ADMIN_WORKSPACE_UID) || null;
        const adminAccount = overview.accounts.find((a) => a.uid === ADMIN_WORKSPACE_UID) || null;
        res.json({
          role: 'admin',
          token: session.token,
          email: ADMIN_EMAIL,
          envOverride: false,
          profile: adminProfile,
          account: adminAccount,
        });
        return;
      }

      const authResult = workspaceStore.authenticateUser(needle, password);
      if (!authResult) {
        res.status(401).json({ error: 'Invalid username/email or password.' });
        return;
      }

      if (authResult.status === 'approved') {
        res.json({ role: 'user', uid: authResult.uid });
        return;
      }

      res.json({
        role: authResult.status,
        uid: authResult.uid,
        request: authResult.request,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Sign-in failed' });
    }
  });

  app.post('/api/auth/admin-setup', express.json({ limit: '16kb' }), (req, res) => {
    try {
      const envPass = getEnvAdminPasscode();
      if (envPass || readStoredAdminAuth()) {
        res.status(409).json({ error: 'Admin password is already configured. Please sign in.' });
        return;
      }
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      if (password.length < 8 || password.length > 128) {
        res.status(400).json({ error: 'Admin password must be between 8 and 128 characters.' });
        return;
      }

      const { salt, hash } = hashAdminPassword(password);
      const record: StoredAdminAuth = {
        salt,
        hash,
        updatedAt: new Date().toISOString(),
        updatedBy: ADMIN_EMAIL,
      };
      if (!workspaceStore.claimAdminAuth(record)) {
        res.status(409).json({ error: 'Admin password was already claimed.' });
        return;
      }

      const session = createAdminSessionToken(ADMIN_WORKSPACE_UID, ADMIN_EMAIL);
      const overview = workspaceStore.getAdminOverview();
      const adminProfile = overview.profiles.find((p) => p.uid === ADMIN_WORKSPACE_UID) || null;
      const adminAccount = overview.accounts.find((a) => a.uid === ADMIN_WORKSPACE_UID) || null;
      res.json({
        role: 'admin',
        token: session.token,
        email: ADMIN_EMAIL,
        envOverride: false,
        profile: adminProfile,
        account: adminAccount,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Admin setup failed' });
    }
  });

  app.get('/api/workspace/state', (req, res) => {
    const uid = typeof req.query.uid === 'string' ? req.query.uid : undefined;
    res.json(workspaceStore.getState(uid));
  });

  app.post('/api/workspace/example/login', (_req, res) => {
    try {
      const result = workspaceStore.seedAndLoginExample();
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Could not load example user' });
    }
  });

  app.post('/api/workspace/example/remove', (_req, res) => {
    try {
      const result = workspaceStore.removeExampleUsers();
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Could not remove example users' });
    }
  });

  app.post('/api/workspace/signup', express.json({ limit: '32kb' }), (req, res) => {
    try {
      const request = workspaceStore.submitSignup({
        displayName: typeof req.body?.displayName === 'string' ? req.body.displayName : '',
        username: typeof req.body?.username === 'string' ? req.body.username : '',
        email: typeof req.body?.email === 'string' ? req.body.email : '',
        password: typeof req.body?.password === 'string' ? req.body.password : '',
      });
      res.json({ request });
    } catch (err) {
      const status = (err as { status?: number }).status || 400;
      res.status(status).json({ error: err instanceof Error ? err.message : 'Sign-up failed' });
    }
  });

  app.post('/api/workspace/signup-decision', express.json({ limit: '32kb' }), async (req, res) => {
    try {
      const authHeader = req.headers.authorization || '';
      const tokenMatch = authHeader.match(/^Bearer\s+(.+)$/i);
      const adminSession = String(req.headers['x-admin-session'] || '');
      let reviewer = ADMIN_EMAIL;

      if (tokenMatch) {
        const claims = await verifyBearerToken(tokenMatch[1]);
        if (!claims.email || claims.email.toLowerCase() !== ADMIN_EMAIL) {
          res.status(403).json({ error: 'Only admin can accept or cancel sign-up requests.' });
          return;
        }
        reviewer = claims.email;
      } else if (!verifyAdminSessionToken(adminSession, ADMIN_WORKSPACE_UID, ADMIN_EMAIL)) {
        res.status(401).json({ error: 'Admin session required to approve or cancel sign-up requests.' });
        return;
      }

      const requestUid = typeof req.body?.requestUid === 'string' ? req.body.requestUid : '';
      const decision = req.body?.decision === 'approved' ? 'approved' : 'rejected';
      const request = workspaceStore.decideSignup(requestUid, decision, reviewer);
      res.json({ request });
    } catch (err) {
      const status = (err as { status?: number }).status || 400;
      res.status(status).json({ error: err instanceof Error ? err.message : 'Decision failed' });
    }
  });

  app.post('/api/workspace/action', express.json({ limit: '256kb' }), (req, res) => {
    try {
      const uid = typeof req.body?.uid === 'string' ? req.body.uid : '';
      const action = typeof req.body?.action === 'string' ? req.body.action : '';
      const payload =
        req.body?.payload && typeof req.body.payload === 'object'
          ? (req.body.payload as Record<string, unknown>)
          : {};
      const result = workspaceStore.performAction(uid, action, payload);
      res.json(result);
    } catch (err) {
      const status = (err as { status?: number }).status || 400;
      res.status(status).json({ error: err instanceof Error ? err.message : 'Action failed' });
    }
  });

  app.get('/api/workspace/admin/overview', async (req, res) => {
    try {
      const claims = await requireVerifiedAdmin(req);
      const sessionToken = String(req.headers['x-admin-session'] || '');
      if (!verifyAdminSessionToken(sessionToken, claims.sub, claims.email)) {
        res.status(401).json({ error: 'Admin session expired. Please unlock again.' });
        return;
      }
      res.json(workspaceStore.getAdminOverview());
    } catch (err) {
      const status = (err as { status?: number }).status || 401;
      res.status(status).json({ error: err instanceof Error ? err.message : 'Unauthorized' });
    }
  });

  app.get('/api/admin/database', async (req, res) => {
    try {
      const claims = await requireVerifiedAdmin(req);
      const sessionToken = String(req.headers['x-admin-session'] || '');
      if (!verifyAdminSessionToken(sessionToken, claims.sub, claims.email)) {
        res.status(401).json({ error: 'Admin session expired. Please unlock again.' });
        return;
      }
      res.json(workspaceStore.getDatabaseSummary());
    } catch (err) {
      const status = (err as { status?: number }).status || 401;
      res.status(status).json({ error: err instanceof Error ? err.message : 'Unauthorized' });
    }
  });

  app.get('/api/admin/database/table/:tableName', async (req, res) => {
    try {
      const claims = await requireVerifiedAdmin(req);
      const sessionToken = String(req.headers['x-admin-session'] || '');
      if (!verifyAdminSessionToken(sessionToken, claims.sub, claims.email)) {
        res.status(401).json({ error: 'Admin session expired. Please unlock again.' });
        return;
      }
      const limitRows = Number(req.query.limit || 100);
      res.json(workspaceStore.inspectTable(String(req.params.tableName || ''), limitRows));
    } catch (err) {
      const status = (err as { status?: number }).status || 400;
      res.status(status).json({ error: err instanceof Error ? err.message : 'Unable to inspect table' });
    }
  });

  app.get('/api/admin/database/export', async (req, res) => {
    try {
      const claims = await requireVerifiedAdmin(req);
      const sessionToken = String(req.headers['x-admin-session'] || '');
      if (!verifyAdminSessionToken(sessionToken, claims.sub, claims.email)) {
        res.status(401).json({ error: 'Admin session expired. Please unlock again.' });
        return;
      }
      const snapshot = workspaceStore.exportDatabaseSnapshot();
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Content-Disposition', 'attachment; filename="tosay-database-backup.json"');
      res.send(JSON.stringify(snapshot, null, 2));
    } catch (err) {
      const status = (err as { status?: number }).status || 401;
      res.status(status).json({ error: err instanceof Error ? err.message : 'Export failed' });
    }
  });

  app.post('/api/media/upload', express.raw({ type: '*/*', limit: '26mb' }), async (req, res) => {
    try {
      const authHeader = req.headers.authorization || '';
      const tokenMatch = authHeader.match(/^Bearer\s+(.+)$/i);
      const workspaceUid = String(req.headers['x-workspace-uid'] || '').trim();
      let ownerUid = workspaceUid;
      if (tokenMatch) {
        const claims = await verifyBearerToken(tokenMatch[1]);
        ownerUid = claims.sub;
      } else if (!workspaceUid || !workspaceStore.hasProfile(workspaceUid)) {
        res.status(401).json({ error: 'Authentication required' });
        return;
      }

      const mimeHeader = String(req.headers['x-file-mime'] || req.headers['content-type'] || '');
      const normalizedMime = mimeHeader.split(';')[0].trim().toLowerCase();
      const extension = MIME_EXTENSIONS[normalizedMime];
      if (!extension) {
        res.status(400).json({ error: 'Unsupported media type' });
        return;
      }

      const data = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      if (data.length === 0 || data.length > 25 * 1024 * 1024) {
        res.status(400).json({ error: 'File size must be under 25MB' });
        return;
      }

      const rawName = String(req.headers['x-file-name'] || `upload${extension}`);
      let decodedName = rawName;
      try {
        decodedName = decodeURIComponent(rawName);
      } catch {
        decodedName = rawName;
      }

      const fileKey = `${crypto.randomUUID()}${extension}`;
      const diskPath = path.resolve(UPLOADS_DIR, fileKey);
      if (!diskPath.startsWith(UPLOADS_DIR + path.sep)) {
        res.status(400).json({ error: 'Invalid destination' });
        return;
      }

      await fs.promises.writeFile(diskPath, data);
      const cleanName = cleanDisplayFileName(decodedName);
      workspaceStore.recordMediaAsset({
        fileKey,
        ownerUid,
        mimeType: normalizedMime,
        originalName: cleanName,
        sizeBytes: data.length,
      });
      res.json({
        url: `/api/media/${fileKey}`,
        name: cleanName,
        size: data.length,
        mime: normalizedMime,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Upload error';
      res.status(msg.includes('Token') || msg.includes('Auth') || msg.includes('Verified') ? 401 : 500).json({
        error: msg,
      });
    }
  });

  app.get('/api/media/:fileKey', (req, res) => {
    const fileKey = req.params.fileKey;
    if (!/^[a-f0-9\-]{36}\.[a-z0-9]{2,5}$/i.test(fileKey)) {
      res.status(400).json({ error: 'Invalid file identifier' });
      return;
    }

    const diskPath = path.resolve(UPLOADS_DIR, fileKey);
    if (!diskPath.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(diskPath)) {
      res.status(404).json({ error: 'File not found' });
      return;
    }

    const extension = path.extname(fileKey).toLowerCase();
    const mime = EXT_TO_MIME[extension] || 'application/octet-stream';
    const allowInline = SAFE_INLINE_MIMES.has(mime) && req.query.download !== '1';

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Type', mime);
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader(
      'Content-Disposition',
      allowInline ? 'inline' : `attachment; filename="${fileKey}"`,
    );

    fs.createReadStream(diskPath).pipe(res);
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(DIST_DIR));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(DIST_DIR, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://localhost:${PORT}`);
  });
}

boot().catch((err) => {
  console.error(err);
  process.exit(1);
});
