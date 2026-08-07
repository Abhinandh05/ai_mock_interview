import { Schema, model, models, type Model, type Types } from "mongoose";

export interface UserDoc {
    _id: Types.ObjectId;
    name: string;
    email: string;
    /** bcrypt hash — never the plain password */
    password: string;
    createdAt: Date;
    updatedAt: Date;
}

const userSchema = new Schema<UserDoc>(
    {
        name: { type: String, required: true, trim: true },
        email: {
            type: String,
            required: true,
            unique: true,
            lowercase: true,
            trim: true,
        },
        password: { type: String, required: true },
    },
    { timestamps: true }
);

export const UserModel =
    (models.User as Model<UserDoc>) || model<UserDoc>("User", userSchema);
