import mongoose, { Schema, type InferSchemaType, type HydratedDocument } from 'mongoose';

export const ROLES = ['admin', 'officer', 'student', 'recruiter'] as const;
export type Role = (typeof ROLES)[number];
export const APP_STATUSES = ['applied', 'shortlisted', 'aptitude', 'technical', 'hr', 'selected', 'offered', 'accepted', 'declined', 'rejected', 'withdrawn'] as const;
export type AppStatus = (typeof APP_STATUSES)[number];
export const ROUNDS = ['aptitude', 'technical', 'hr'] as const;
export const DRIVE_STATUSES = ['pending', 'open', 'closed', 'completed'] as const;
export const DRIVE_TYPES = ['Full-time', 'Internship', 'Internship + PPO'] as const;

const ts = { timestamps: true } as const;
const ref = (model: string, required = true) => ({ type: Schema.Types.ObjectId, ref: model, required, index: true });

const userSchema = new Schema({
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  passwordHash: { type: String, required: true, select: false },
  role: { type: String, enum: ROLES, required: true, index: true },
  active: { type: Boolean, default: true },
  company: ref('Company', false),
  tokenVersion: { type: Number, default: 0 },
  resetTokenHash: { type: String, select: false },
  resetExpires: { type: Date, select: false },
  lastLogin: Date,
}, ts);

const resumeSchema = new Schema({
  originalName: { type: String, required: true },
  size: Number,
  isPrimary: { type: Boolean, default: false },
  uploadedAt: { type: Date, default: Date.now },
});

const studentSchema = new Schema({
  user: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
  rollNo: { type: String, required: true, unique: true, uppercase: true, trim: true },
  department: { type: String, required: true, index: true },
  batch: { type: Number, required: true },
  cgpa: { type: Number, default: 0, min: 0, max: 10 },
  backlogs: { type: Number, default: 0, min: 0 },
  tenth: { type: Number, default: 0, min: 0, max: 100 },
  twelfth: { type: Number, default: 0, min: 0, max: 100 },
  semesters: [{ _id: false, semester: Number, sgpa: Number }],
  skills: [String],
  phone: { type: String, default: '' },
  about: { type: String, default: '' },
  linkedin: { type: String, default: '' },
  github: { type: String, default: '' },
  resumes: [resumeSchema],
  verified: { type: Boolean, default: false },
  placed: { type: Boolean, default: false },
}, ts);

const companySchema = new Schema({
  name: { type: String, required: true, unique: true, trim: true },
  industry: { type: String, required: true },
  website: { type: String, default: '' },
  location: { type: String, default: '' },
  description: { type: String, default: '' },
  contactName: { type: String, default: '' },
  contactEmail: { type: String, default: '' },
  status: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending', index: true },
}, ts);

const driveSchema = new Schema({
  company: ref('Company'),
  title: { type: String, required: true },
  description: { type: String, default: '' },
  type: { type: String, enum: DRIVE_TYPES, default: 'Full-time' },
  location: { type: String, default: '' },
  ctc: { type: Number, required: true, min: 0 },
  openings: { type: Number, default: 1, min: 1 },
  minCgpa: { type: Number, default: 0 },
  maxBacklogs: { type: Number, default: 0 },
  departments: [String],
  skills: [String],
  batch: { type: Number, required: true },
  deadline: { type: Date, required: true },
  driveDate: { type: Date, required: true },
  status: { type: String, enum: DRIVE_STATUSES, default: 'pending', index: true },
}, ts);

const applicationSchema = new Schema({
  drive: ref('Drive'),
  company: ref('Company'),
  student: ref('User'),
  resumeId: { type: Schema.Types.ObjectId, required: true },
  status: { type: String, enum: APP_STATUSES, default: 'applied', index: true },
  history: [{ _id: false, status: String, at: { type: Date, default: Date.now }, by: String, note: String }],
}, ts);
applicationSchema.index({ drive: 1, student: 1 }, { unique: true });

const interviewSchema = new Schema({
  application: ref('Application'),
  drive: ref('Drive'),
  company: ref('Company'),
  student: ref('User'),
  round: { type: String, enum: ROUNDS, required: true },
  scheduledAt: { type: Date, required: true },
  mode: { type: String, enum: ['Online', 'On campus'], default: 'On campus' },
  venue: { type: String, default: '' },
  result: { type: String, enum: ['pending', 'pass', 'fail'], default: 'pending' },
  score: { type: Number, min: 0, max: 100 },
  feedback: { type: String, default: '' },
}, ts);
interviewSchema.index({ application: 1, round: 1 }, { unique: true });

const offerSchema = new Schema({
  application: { type: Schema.Types.ObjectId, ref: 'Application', required: true, unique: true },
  drive: ref('Drive'),
  company: ref('Company'),
  student: ref('User'),
  role: { type: String, required: true },
  ctc: { type: Number, required: true },
  joiningDate: { type: Date, required: true },
  respondBy: { type: Date, required: true },
  status: { type: String, enum: ['offered', 'accepted', 'declined', 'revoked'], default: 'offered' },
  confirmed: { type: Boolean, default: false },
  confirmedAt: Date,
}, ts);

const notificationSchema = new Schema({
  user: ref('User'),
  title: { type: String, required: true },
  body: { type: String, default: '' },
  link: { type: String, default: '' },
  read: { type: Boolean, default: false },
}, ts);

const announcementSchema = new Schema({
  title: { type: String, required: true },
  body: { type: String, required: true },
  audience: { type: String, enum: ['all', 'student', 'recruiter', 'officer'], default: 'all' },
  pinned: { type: Boolean, default: false },
  authorName: String,
}, ts);

const auditSchema = new Schema({
  actorName: String,
  actorRole: String,
  action: { type: String, required: true },
  entity: String,
  details: String,
  ip: String,
}, ts);

const settingSchema = new Schema({
  key: { type: String, unique: true, default: 'main' },
  collegeName: { type: String, default: 'Northfield Institute of Technology' },
  departments: { type: [String], default: ['CSE', 'IT', 'ECE', 'EEE', 'MECH', 'CIVIL'] },
  studentRegistration: { type: Boolean, default: true },
  recruiterRegistration: { type: Boolean, default: true },
  onePlacementPolicy: { type: Boolean, default: true },
  requireVerifiedProfile: { type: Boolean, default: true },
}, ts);

// File bytes live in their own collection so student queries stay small and uploads survive redeploys.
const resumeFileSchema = new Schema({
  _id: { type: Schema.Types.ObjectId, required: true },
  student: ref('User'),
  data: { type: Buffer, required: true },
}, ts);

export const ResumeFile = mongoose.model('ResumeFile', resumeFileSchema);
export const User = mongoose.model('User', userSchema);
export const Student = mongoose.model('Student', studentSchema);
export const Company = mongoose.model('Company', companySchema);
export const Drive = mongoose.model('Drive', driveSchema);
export const Application = mongoose.model('Application', applicationSchema);
export const Interview = mongoose.model('Interview', interviewSchema);
export const Offer = mongoose.model('Offer', offerSchema);
export const Notification = mongoose.model('Notification', notificationSchema);
export const Announcement = mongoose.model('Announcement', announcementSchema);
export const AuditLog = mongoose.model('AuditLog', auditSchema);
export const Setting = mongoose.model('Setting', settingSchema);

export type UserDoc = HydratedDocument<InferSchemaType<typeof userSchema>>;
export type StudentData = InferSchemaType<typeof studentSchema>;
export type DriveData = InferSchemaType<typeof driveSchema>;
