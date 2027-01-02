import type { Request } from 'express';
import nodemailer from 'nodemailer';
import { config } from '../config.js';
import { AuditLog, Notification, Setting, User, type Role } from '../models.js';

export async function getSettings() {
  return (await Setting.findOne({ key: 'main' })) ?? (await Setting.create({ key: 'main' }));
}

export async function audit(req: Request, action: string, entity: string, details = '') {
  await AuditLog.create({ actorName: req.user?.name ?? 'Anonymous', actorRole: req.user?.role ?? '', action, entity, details, ip: req.ip });
}

export async function notify(users: unknown[], title: string, body = '', link = '') {
  if (users.length) await Notification.insertMany(users.map((user) => ({ user, title, body, link })));
}

export async function notifyRole(roles: Role[], title: string, body = '', link = '', filter: object = {}) {
  const users = await User.find({ role: { $in: roles }, active: true, ...filter }).select('_id');
  await notify(users.map((u) => u._id), title, body, link);
}

export async function sendResetMail(to: string, link: string) {
  if (config.smtpUrl) {
    await nodemailer.createTransport(config.smtpUrl).sendMail({
      from: config.mailFrom, to, subject: 'Reset your placement portal password',
      text: `Use this link within 30 minutes to choose a new password:\n\n${link}\n\nIf you did not ask for this, ignore this email.`,
    });
  } else if (!config.production) {
    console.log(`\n[dev mail] Password reset for ${to}:\n${link}\n`);
  } else {
    console.warn('SMTP_URL is not set; password reset email was not sent');
  }
}
