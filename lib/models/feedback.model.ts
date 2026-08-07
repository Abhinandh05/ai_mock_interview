import { Schema, model, models, type Model, type Types } from "mongoose";

export interface CategoryScore {
    name: string;
    score: number;
    comment: string;
}

export interface FeedbackDoc {
    _id: Types.ObjectId;
    interviewId: Types.ObjectId;
    userId: Types.ObjectId;
    totalScore: number;
    categoryScores: CategoryScore[];
    strengths: string[];
    areasForImprovement: string[];
    finalAssessment: string;
    createdAt: Date;
    updatedAt: Date;
}

const categoryScoreSchema = new Schema<CategoryScore>(
    {
        name: { type: String, required: true },
        score: { type: Number, required: true },
        comment: { type: String, default: "" },
    },
    { _id: false }
);

const feedbackSchema = new Schema<FeedbackDoc>(
    {
        interviewId: {
            type: Schema.Types.ObjectId,
            ref: "Interview",
            required: true,
            index: true,
        },
        userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
        totalScore: { type: Number, default: 0 },
        categoryScores: { type: [categoryScoreSchema], default: [] },
        strengths: { type: [String], default: [] },
        areasForImprovement: { type: [String], default: [] },
        finalAssessment: { type: String, default: "" },
    },
    { timestamps: true }
);

// One feedback document per (interview, user) pair.
feedbackSchema.index({ interviewId: 1, userId: 1 }, { unique: true });

export const FeedbackModel =
    (models.Feedback as Model<FeedbackDoc>) ||
    model<FeedbackDoc>("Feedback", feedbackSchema);
