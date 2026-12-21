import mongoose, { Schema } from 'mongoose';

const personRefSchema = new Schema({
  householdId: { type: Schema.Types.ObjectId, required: true },
  memberId: { type: Schema.Types.ObjectId, required: true },
}, { _id: false });

const childSchema = new Schema({
  householdId: { type: Schema.Types.ObjectId, required: true },
  memberId: { type: Schema.Types.ObjectId, required: true },
  parentIds: [{ type: Schema.Types.ObjectId, required: true }],
}, { _id: false });

const familySchema = new Schema({
  owner: { type: Schema.Types.ObjectId, ref: 'user', required: true, index: true },
  familyKey: { type: String, required: true },
  revision: { type: Number, default: 0 },
  parents: { type: [personRefSchema], required: true },
  children: { type: [childSchema], default: [] },
}, { versionKey: false, timestamps: true });

const Family = mongoose.models.Family || mongoose.model('Family', familySchema);
export default Family;
