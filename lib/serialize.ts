import type { FeedbackDoc } from "@/lib/models/feedback.model";
import type { InterviewDoc } from "@/lib/models/interview.model";
import type { UserDoc } from "@/lib/models/user.model";

/**
 * Mongoose documents (ObjectIds, Dates) cannot cross the server/client boundary
 * in React Server Components, so every read is mapped to a plain object first.
 */

const toId = (value: unknown) => String(value ?? "");

const toISO = (value: unknown) =>
    value instanceof Date ? value.toISOString() : String(value ?? "");

export function serializeUser(doc: Pick<UserDoc, "_id" | "name" | "email">): User {
    return {
        id: toId(doc._id),
        name: doc.name,
        email: doc.email,
    };
}

export function serializeInterview(doc: InterviewDoc): Interview {
    return {
        id: toId(doc._id),
        userId: toId(doc.userId),
        category: doc.category === "mba" ? "mba" : "tech",
        role: doc.role,
        level: doc.level,
        type: doc.type,
        techstack: doc.techstack ?? [],
        questions: doc.questions ?? [],
        finalized: Boolean(doc.finalized),
        coverImage: doc.coverImage,
        createdAt: toISO(doc.createdAt),
    };
}

export function serializeFeedback(doc: FeedbackDoc): Feedback {
    return {
        id: toId(doc._id),
        interviewId: toId(doc.interviewId),
        userId: toId(doc.userId),
        totalScore: doc.totalScore ?? 0,
        categoryScores: doc.categoryScores ?? [],
        strengths: doc.strengths ?? [],
        areasForImprovement: doc.areasForImprovement ?? [],
        finalAssessment: doc.finalAssessment ?? "",
        createdAt: toISO(doc.createdAt),
    };
}
