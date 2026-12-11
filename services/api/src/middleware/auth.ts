import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { v4 as uuid } from 'uuid';
import { config } from '../config';
import { Role, erpStore } from '../store/erpStore';

export interface AuthUser {
  id: string;
  orgId: string;
  email: string;
  role: Role;
  branchCode: string;
  departmentCode: string;
  warehouseCode: string;
  approvalLimit: number;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
      correlationId: string;
    }
  }
}

export function attachCorrelationId(req: Request, res: Response, next: NextFunction): void {
  const cid = (req.headers['x-request-id'] as string) || uuid();
  req.correlationId = cid;
  res.setHeader('X-Request-Id', cid);
  next();
}

export function authenticate(req: Request, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'UNAUTHORIZED', message: 'Missing bearer token', correlationId: req.correlationId });
    return;
  }
  const token = header.slice(7);
  try {
    const decoded = jwt.verify(token, config.jwtSecret) as AuthUser;
    const exists = erpStore.users.find((u) => u.id === decoded.id && u.orgId === decoded.orgId);
    if (!exists) {
      res.status(401).json({ error: 'UNAUTHORIZED', message: 'User not active', correlationId: req.correlationId });
      return;
    }
    req.user = decoded;
    next();
  } catch {
    res.status(401).json({ error: 'INVALID_TOKEN', message: 'Token expired or invalid', correlationId: req.correlationId });
  }
}

export function requireRole(...roles: Role[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'UNAUTHORIZED', message: 'Authentication required', correlationId: req.correlationId });
      return;
    }
    if (req.user.role === 'erp_admin' || roles.includes(req.user.role)) {
      next();
      return;
    }
    res.status(403).json({
      error: 'FORBIDDEN',
      message: `Role ${req.user.role} lacks permission for this action`,
      correlationId: req.correlationId
    });
  };
}
