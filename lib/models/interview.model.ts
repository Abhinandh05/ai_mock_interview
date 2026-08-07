import { Schema, model, models, type Model, type Types } from "mongoose";

export interface TranscriptEntry {
    role: string;
    content: string;
}

export interface InterviewDoc {
    _id: Types.ObjectId;
    userId: Types.ObjectId;
    /** "tech" or "mba" — decides how questions and feedback are framed. */
    category: string;
    role: string;
    level: string;
    type: string;
    techstack: string[];
    questions: string[];
    transcript: TranscriptEntry[];
    finalized: boolean;
    coverImage?: string;
    createdAt: Date;
    updatedAt: Date;
}

const transcriptSchema = new Schema<TranscriptEntry>(
    {
        role: { type: String, required: true },
        content: { type: String, required: true },
    },
    { _id: false }
);

const interviewSchema = new Schema<InterviewDoc>(
    {
        userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
        // Interviews created before role selection existed were all tech ones.
        category: { type: String, enum: ["tech", "mba"], default: "tech" },
        role: { type: String, required: true },
        level: { type: String, default: "" },
        type: { type: String, default: "" },
        techstack: { type: [String], default: [] },
        questions: { type: [String], default: [] },
        transcript: { type: [transcriptSchema], default: [] },
        finalized: { type: Boolean, default: false },
        coverImage: { type: String },
    },
    { timestamps: true }
);

// Backs the "latest interviews" feed: finalized ones, newest first.
interviewSchema.index({ finalized: 1, createdAt: -1 });

export const InterviewModel =
    (models.Interview as Model<InterviewDoc>) ||
    model<InterviewDoc>("Interview", interviewSchema);
