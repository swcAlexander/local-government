import mongoose, { Schema } from "mongoose";
import { handlleSaveError, runValidateAtupdate } from "./hooks";

const membersSchema = new Schema({
    name: { type: String, required: true },
    surname: { type: String, required: true },
    fatherName: { type: String, required: true },
    birthday: { type: Date, required: true },
    dateOfRegistration: { type: Date },
    dateOfDischarge: { type: Date },
    isOwner: { type: Boolean, default: false }
});

const groundSchema = new Schema({
    residentialBuildingMaintenance: {
        type: Number,
        default: 0,
    },
    personalFarm: {
        type: Number,
        default: 0,
    },
    shareOfArableLand: {
        type: Number,
        default: 0,
    },
    shareOfHayfield: {
        type: Number,
        default: 0,
    },
    rentOfArableLand: {
        type: Number,
        default: 0,
    },
    rentOfHayfield: {
        type: Number,
        default: 0,
    },
    useingOfArableLand: {
        type: Number,
        default: 0,
    },
    useingOfHayfield: {
        type: Number,
        default: 0,
    },
    
})

const addressSchema = new Schema({
    settlement: { type: String, trim: true },
    street: { type: String, trim: true },
    houseNumber: { type: String, trim: true },
}, { _id: false });

const objectSchema = new Schema({
    owner: {
        type: Schema.Types.ObjectId,
        ref: 'user',
        required: true,
        index: true,
    },
    account: {
        type: String,
        required: true,
    },
    year: {
        type: Number,
        required: true,
    },
    totalArea: {
        type: Number,
        required: true,
    },
    livinSpace: {
        type: Number,
    },
    numberOfRooms: {
        type: Number,
    },
    empty: {
        type: Boolean,
        default: false,
    },
    address: addressSchema,
    ownership: membersSchema,
    householdMembers: {type: [membersSchema]},
    familyRevision: { type: Number, default: 0 },
    ground: {type: groundSchema, required: true, }
    
}, { versionKey: false, timestamps: true })

objectSchema.pre('findOneAndUpdate', runValidateAtupdate);
objectSchema.post('findOneAndUpdate', handlleSaveError);
objectSchema.post('save', handlleSaveError);

const HouseholdObject =
  mongoose.models.Object || mongoose.model("Object", objectSchema);
export default HouseholdObject;