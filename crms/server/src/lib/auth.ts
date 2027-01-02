import type { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { User, type Role, type UserDoc } from '../models.js';
import { HttpError } from './http.js';

declare global { namespace Express { interface Request { user: UserDoc } } }

export const COOKIE = 'crms_token';
const cookieOptions = { httpOnly: true, sameSite: config.cookieSameSite, secure: config.production || config.cookieSameSite === 'none', path: '/' };

export function setSession(res: Response, user: UserDoc) {
  const token = jwt.sign({ sub: String(user._id), v: user.tokenVersion }, config.jwtSecret, { expiresIn: '8h' });
  res.cookie(COOKIE, token, { ...cookieOptions, maxAge: 8 * 3600_000 });
}
export const clearSession = (res: Response) => res.clearCookie(COOKIE, cookieOptions);

export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  let payload: jwt.JwtPayload;
  try {
    payload = jwt.verify(req.cookies?.[COOKIE] ?? '', config.jwtSecret, { algorithms: ['HS256'] }) as jwt.JwtPayload;
  } catch {
    throw new HttpError(401, 'Please sign in to continue');
  }
  const user = await User.findById(payload.sub);
  if (!user || !user.active || user.tokenVersion !== payload.v) throw new HttpError(401, 'Your session has ended');
  req.user = user as UserDoc;
  next();
}

export const allow = (...roles: Role[]) => (req: Request, _res: Response, next: NextFunction) => {
  if (!roles.includes(req.user.role as Role)) throw new HttpError(403, 'You do not have permission to do that');
  next();
};
export const STAFF: Role[] = ['admin', 'officer'];
export const isStaff = (u: UserDoc) => u.role === 'admin' || u.role === 'officer';
