import mongoose, { Schema } from 'mongoose';
import { handlleSaveError, runValidateAtupdate } from './hooks';

export const validRegex =
  /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)*$/;

export interface IUser {
  email: string;
  password?: string;
  subscription?: 'starter' | 'pro' | 'business';
  avatarURL?: string;
  fullName?: string;
  position?: string;
  settlement?: string;
  manualMapLocation?: { latitude: number; longitude: number; katottg?: string; settlement?: string };
  organization?: string;
  katottg?: string;
  phone?: string;
  edrpou?: string;
  shortName?: string;
  actDate?: string;
  actCommunity?: string;
  actCommissionChair?: string;
  actCommissionChairPosition?: string;
  actApproverName?: string;
  actApproverPosition?: string;
  actCommissionMembers?: string[];
  writeoffItems?: Array<{ name?: string; unit?: string }>;
  token?: string;
  googleId?: string;
  verify?: boolean;
  verificationToken?: string;
  resetPasswordToken?: string;
  resetPasswordExpires?: Date;
  resetPasswordRequestedAt?: Date;
  authVersion?: number;
  twoFactorEnabled?: boolean;
  twoFactorSecret?: string;
  twoFactorLastStep?: number;
  twoFactorRecoveryCodes?: string[];
  twoFactorAttemptWindow?: Date;
  twoFactorAttempts?: number;
}

const manualMapLocationSchema = new Schema(
  {
    latitude: { type: Number, required: true, min: -90, max: 90 },
    longitude: { type: Number, required: true, min: -180, max: 180 },
    katottg: { type: String, default: '' },
    settlement: { type: String, default: '' },
  },
  { _id: false }
);
const userSchema = new Schema<IUser>(
  {
    password: {
      type: String,
      required: false,
    },
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
    },
    subscription: {
      type: String,
      enum: ['starter', 'pro', 'business',],
      default: 'starter',
    },
    avatarURL: {
      type: String,
    },
    fullName: {
      type: String,
      trim: true,
      maxlength: 150,
    },
    position: {
      type: String,
      trim: true,
      maxlength: 150,
    },
    settlement: {
      type: String,
      trim: true,
      maxlength: 150,
    },
    manualMapLocation: {
      type: manualMapLocationSchema,
      required: false,
    },
    organization: {
      type: String,
      trim: true,
      maxlength: 150,
    },
    katottg: {
      type: String,
      trim: true,
      maxlength: 150,
    },
    phone: {
      type: String,
      trim: true,
      maxlength: 150,
    },
    edrpou: {
      type: String,
      trim: true,
      maxlength: 150,
    },
    shortName: {
      type: String,
      trim: true,
      maxlength: 150,
    },
    actDate: { type: String, default: '' },
    actCommunity: { type: String, trim: true, maxlength: 150, default: '' },
    actCommissionChair: { type: String, trim: true, maxlength: 150, default: '' },
    actCommissionChairPosition: { type: String, trim: true, maxlength: 150, default: '' },
    actApproverName: { type: String, trim: true, maxlength: 150, default: '' },
    actApproverPosition: { type: String, trim: true, maxlength: 150, default: '' },
    actCommissionMembers: { type: [String], default: [] },
    writeoffItems: {
      type: [{ name: String, unit: String }],
      default: [],
    },
    token: {
      type: String,
    },
    googleId: {
      type: String,
      unique: true,
      sparse: true,
    },
    verify: {
      type: Boolean,
      default: false,
    },
    verificationToken: {
      type: String,
    },
    resetPasswordToken: {
      type: String,
      select: false,
    },
    resetPasswordExpires: {
      type: Date,
      select: false,
    },
    resetPasswordRequestedAt: {
      type: Date,
      select: false,
    },
    authVersion: { type: Number, default: 0 },
    twoFactorEnabled: { type: Boolean, default: false },
    twoFactorSecret: { type: String, select: false },
    twoFactorLastStep: { type: Number, select: false },
    twoFactorRecoveryCodes: { type: [String], select: false },
    twoFactorAttemptWindow: { type: Date, select: false },
    twoFactorAttempts: { type: Number, select: false },
  },
  { versionKey: false, timestamps: true }
);

userSchema.pre('findOneAndUpdate', runValidateAtupdate);
userSchema.post('findOneAndUpdate', handlleSaveError);
userSchema.post('save', handlleSaveError);

const User =
  (mongoose.models.user as mongoose.Model<IUser> | undefined) || mongoose.model<IUser>('user', userSchema);
export default User;
