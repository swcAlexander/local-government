import mongoose, { Schema } from 'mongoose';
import { handlleSaveError, runValidateAtupdate } from './hooks';

export const validRegex =
  /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)*$/;
const userSchema = new Schema(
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
  },
  { versionKey: false, timestamps: true }
);

userSchema.pre('findOneAndUpdate', runValidateAtupdate);
userSchema.post('findOneAndUpdate', handlleSaveError);
userSchema.post('save', handlleSaveError);

const User =
  mongoose.models.user || mongoose.model('user', userSchema);
export default User;
