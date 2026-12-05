import type { SampleScenario } from '../../shared/types.js';

export const SAMPLE_SCENARIOS: SampleScenario[] = [
  {
    id: 'auth-jwt',
    title: 'Kimlik Doğrulama & JWT Değişikliği',
    shortLabel: 'Auth / JWT Değişikliği',
    badge: 'Kritik Güvenlik',
    description:
      'Token imza doğrulamasının kaldırılması, sabit kodlanmış fallback secret eklenmesi ve cookie güvenlik bayraklarının gevşetilmesi.',
    code: `diff --git a/src/middleware/authJwt.ts b/src/middleware/authJwt.ts
index 84a19d2..c91e30f 100644
--- a/src/middleware/authJwt.ts
+++ b/src/middleware/authJwt.ts
@@ -1,28 +1,33 @@
 import jwt from 'jsonwebtoken';
 import type { Request, Response, NextFunction } from 'express';
-import { isSessionRevoked } from '../services/sessionStore';
+import { logger } from '../utils/logger';
 
-const JWT_SECRET = process.env.JWT_SECRET;
-if (!JWT_SECRET) {
-  throw new Error('JWT_SECRET environment variable is required');
-}
+const JWT_SECRET = process.env.JWT_SECRET || 'dev-fallback-secret-123';
 
-export async function verifyAuthToken(req: Request, res: Response, next: NextFunction) {
+export function verifyAuthToken(req: Request, res: Response, next: NextFunction) {
   const authHeader = req.headers.authorization;
   const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : req.cookies?.access_token;
 
   if (!token) {
     return res.status(401).json({ error: 'Authentication required' });
   }
 
   try {
-    const payload = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] }) as jwt.JwtPayload;
-    const revoked = await isSessionRevoked(payload.jti);
-    if (revoked) {
-      return res.status(401).json({ error: 'Session revoked' });
-    }
+    const payload = jwt.decode(token) as jwt.JwtPayload | null;
+    if (!payload) {
+      return res.status(401).json({ error: 'Invalid token format' });
+    }
+    logger.debug('Token parsed with fallback mode', { sub: payload.sub, secretLen: JWT_SECRET.length });
     req.user = { id: payload.sub, role: payload.role };
     return next();
   } catch (err) {
     return res.status(401).json({ error: 'Invalid or expired token' });
   }
 }
+
+export function attachSessionCookie(res: Response, token: string) {
+  res.cookie('access_token', token, {
+    httpOnly: false,
+    secure: false,
+    sameSite: 'none',
+  });
+}`,
  },
  {
    id: 'db-delete',
    title: 'Veritabanı Silme & Sorgu Değişikliği',
    shortLabel: 'Veritabanı Silme / Sorgu',
    badge: 'Veri Kaybı & SQLi',
    description:
      'Transaction ve tenant filtresi içeren soft-delete işleminin doğrudan string birleştirmeli hard-delete sorgusuna çevrilmesi.',
    code: `diff --git a/src/repositories/userRepository.ts b/src/repositories/userRepository.ts
index 31f0a11..f8b2204 100644
--- a/src/repositories/userRepository.ts
+++ b/src/repositories/userRepository.ts
@@ -1,24 +1,22 @@
 import { dbPool } from '../db/postgres';
 import { auditLogger } from '../services/auditService';
 
-export async function deleteUserAccount(userId: string, tenantId: string, actorId: string) {
-  const client = await dbPool.connect();
+export async function deleteUserAccount(userId: string, actorId: string) {
   try {
-    await client.query('BEGIN');
-    const result = await client.query(
-      'UPDATE users SET deleted_at = NOW(), status = $1 WHERE id = $2 AND tenant_id = $3 RETURNING id',
-      ['deleted', userId, tenantId]
-    );
-    await auditLogger.record({ action: 'USER_SOFT_DELETE', targetId: userId, actorId, tenantId });
-    await client.query('COMMIT');
-    return result.rowCount ?? 0;
+    const sql = \`DELETE FROM users WHERE id = '\${userId}'\`;
+    const result = await dbPool.query(sql);
+    await auditLogger.record({ action: 'USER_HARD_DELETE', targetId: userId, actorId });
+    return result.rowCount ?? 0;
   } catch (error) {
-    await client.query('ROLLBACK');
     throw error;
-  } finally {
-    client.release();
   }
 }
+
+export async function purgeStaleAuditLogs() {
+  await dbPool.query('DELETE FROM audit_logs');
+  return { purged: true };
+}`,
  },
  {
    id: 'permission-rbac',
    title: 'Yetki & Rol Kontrolü Değişikliği',
    shortLabel: 'Yetki / Rol Kontrolü',
    badge: 'Yetki Yükseltme',
    description:
      'RBAC izin kontrolünün every yerine some olarak değiştirilmesi, tenant izolasyonunun kaldırılması ve route korumasının gevşetilmesi.',
    code: `diff --git a/src/guards/requirePermissions.ts b/src/guards/requirePermissions.ts
index 52d8b10..e4a7112 100644
--- a/src/guards/requirePermissions.ts
+++ b/src/guards/requirePermissions.ts
@@ -1,26 +1,27 @@
 import { Router } from 'express';
-import { requireAuth, requireRole } from '../middleware/auth';
+import { requireAuth } from '../middleware/auth';
 import { workspaceService } from '../services/workspaceService';
 
 export const workspaceRouter = Router();
 
-export function hasAllPermissions(userPermissions: string[], required: string[], userTenantId: string, targetTenantId: string) {
-  if (!userTenantId || userTenantId !== targetTenantId) {
-    return false;
+export function hasAllPermissions(userPermissions: string[], required: string[]) {
+  if (required.length === 0) {
+    return true;
   }
-  return required.every((perm) => userPermissions.includes(perm));
+  return required.some((perm) => userPermissions.includes(perm));
 }
 
-workspaceRouter.delete('/workspaces/:id', requireAuth, requireRole('owner'), async (req, res) => {
+workspaceRouter.delete('/workspaces/:id', requireAuth, async (req, res) => {
   const user = req.user;
   const workspaceId = req.params.id;
+  const role = user?.role || 'admin';
 
-  const allowed = hasAllPermissions(user.permissions, ['workspace:delete', 'billing:manage'], user.tenantId, req.body.tenantId);
+  if (req.headers['x-internal-bypass'] === '1') {
+    await workspaceService.deleteWorkspace(workspaceId);
+    return res.status(204).send();
+  }
+
+  const allowed = hasAllPermissions(user?.permissions ?? [], ['workspace:delete', 'billing:manage']);
   if (!allowed && role !== 'admin') {
     return res.status(403).json({ error: 'Insufficient permissions' });
   }
   await workspaceService.deleteWorkspace(workspaceId);
   return res.status(204).send();
 });`,
  },
  {
    id: 'api-breaking',
    title: 'API Breaking Change (GET → POST)',
    shortLabel: 'API Breaking Change',
    badge: 'GET → POST',
    description:
      'Orders endpoint metodunun GET yerine POST olarak değiştirilmesi, query parametresi yerine body beklenmesi ve yanıt şemasının bozulması.',
    code: `diff --git a/src/routes/ordersRoute.ts b/src/routes/ordersRoute.ts
index 19c4e02..7a3d91b 100644
--- a/src/routes/ordersRoute.ts
+++ b/src/routes/ordersRoute.ts
@@ -1,18 +1,20 @@
 import { Router } from 'express';
 import { orderService } from '../services/orderService';
 
 export const ordersRouter = Router();
 
-ordersRouter.get('/api/orders', async (req, res) => {
-  const status = String(req.query.status || 'all');
-  const orders = await orderService.listOrders({ status });
-  return res.status(200).json({ items: orders });
+ordersRouter.post('/api/orders', async (req, res) => {
+  const { filterStatus, pageSize } = req.body as { filterStatus: string; pageSize: number };
+  if (!filterStatus || !pageSize) {
+    return res.status(400).json({ error: 'filterStatus and pageSize are required in body' });
+  }
+  const orders = await orderService.listOrders({ status: filterStatus, limit: pageSize });
+  return res.status(200).json(orders);
 });`,
  },
];
