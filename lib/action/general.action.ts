"use server";

import { generateObject } from "ai";
import { revalidatePath } from "next/cache";

import { feedbackSchema } from "@/constants";
import { getCurrentUser } from "@/lib/action/auth.action";
import { groqModel } from "@/lib/groq";
import { connectToDatabase, isValidObjectId } from "@/lib/mongodb";
import { FeedbackModel } from "@/lib/models/feedback.model";
import { InterviewModel } from "@/lib/models/interview.model";
import { serializeFeedback, serializeInterview } from "@/lib/serialize";

export async function createFeedback(params: CreateFeedbackParams) {
    const { interviewId, userId, transcript, feedbackId } = params;

    try {
        if (!isValidObjectId(interviewId) || !isValidObjectId(userId)) {
            console.error("createFeedback: invalid interviewId or userId");
            return { success: false };
        }

        // Server actions are public endpoints — only let the signed-in user
        // write feedback for themselves.
        const currentUser = await getCurrentUser();
        if (!currentUser || currentUser.id !== userId) {
            console.error("createFeedback: not authorised for this user");
            return { success: false };
        }

        await connectToDatabase();

        const formattedTranscript = transcript
            .map(
                (sentence: { role: string; content: string }) =>
                    `- ${sentence.role}: ${sentence.content}\n`
            )
            .join("");

        // The score categories are fixed, but what "Technical Knowledge" and
        // "Problem Solving" mean is not — an MBA candidate is judged on
        // frameworks and structure, not on whether they can name an algorithm.
        const interview = await InterviewModel.findById(interviewId).lean();
        const isMba = interview?.category === "mba";

        const knowledgeCriteria = isMba
            ? "Command of the business and functional concepts behind the role, such as the relevant marketing, finance, operations or people frameworks."
            : "Understanding of key concepts for the role.";
        const problemSolvingCriteria = isMba
            ? "Ability to structure an ambiguous business problem, break it into parts, state assumptions and reach a defensible recommendation."
            : "Ability to analyze problems and propose solutions.";
        const contextLine = interview
            ? `This was a ${isMba ? "MBA or management" : "technical"} mock interview for the role of ${interview.role} at the ${interview.level} level, focused on ${interview.type}.`
            : "";

        const { object } = await generateObject({
            model: groqModel(),
            schema: feedbackSchema,
            // Groq exposes JSON mode rather than tool-based structured outputs.
            mode: "json",
            prompt: `
        You are an AI interviewer analyzing a mock interview. Your task is to evaluate the candidate based on structured categories. Be thorough and detailed in your analysis. Don't be lenient with the candidate. If there are mistakes or areas for improvement, point them out.
        ${contextLine}
        Transcript:
        ${formattedTranscript}

        Please score the candidate from 0 to 100 in the following areas. Use these exact category names, in this order, and do not add categories other than the ones provided:
        - **Communication Skills**: Clarity, articulation, structured responses.
        - **Technical Knowledge**: ${knowledgeCriteria}
        - **Problem Solving**: ${problemSolvingCriteria}
        - **Cultural Fit**: Alignment with company values and job role.
        - **Confidence and Clarity**: Confidence in responses, engagement, and clarity.
        `,
            system:
                "You are a professional interviewer analyzing a mock interview. Your task is to evaluate the candidate based on structured categories",
        });

        const feedback = {
            interviewId,
            userId,
            totalScore: object.totalScore,
            categoryScores: object.categoryScores,
            strengths: object.strengths,
            areasForImprovement: object.areasForImprovement,
            finalAssessment: object.finalAssessment,
        };

        // Re-running an interview overwrites the previous feedback instead of
        // piling up documents for the same (interview, user) pair.
        const saved = isValidObjectId(feedbackId)
            ? await FeedbackModel.findByIdAndUpdate(feedbackId, feedback, {
                  new: true,
                  upsert: true,
              })
            : await FeedbackModel.findOneAndUpdate(
                  { interviewId, userId },
                  feedback,
                  { new: true, upsert: true }
              );

        // The home page renders the history list — drop its cached payload so
        // the interview that just ended shows up there straight away.
        revalidatePath("/");

        return { success: true, feedbackId: String(saved?._id) };
    } catch (error) {
        console.error("Error saving feedback:", error);
        return { success: false };
    }
}

export async function getInterviewById(id: string): Promise<Interview | null> {
    if (!isValidObjectId(id)) return null;

    await connectToDatabase();

    const interview = await InterviewModel.findById(id).lean();
    return interview ? serializeInterview(interview) : null;
}

export async function getFeedbackByInterviewId(
    params: GetFeedbackByInterviewIdParams
): Promise<Feedback | null> {
    const { interviewId, userId } = params;

    if (!isValidObjectId(interviewId) || !isValidObjectId(userId)) return null;

    await connectToDatabase();

    const feedback = await FeedbackModel.findOne({ interviewId, userId }).lean();
    return feedback ? serializeFeedback(feedback) : null;
}

/**
 * Every feedback the user has ever received, newest first. The home page needs
 * the score of each past interview, so this fetches them in one query instead
 * of one round trip per card.
 */
export async function getFeedbacksByUserId(userId: string): Promise<Feedback[]> {
    if (!isValidObjectId(userId)) return [];

    await connectToDatabase();

    const feedbacks = await FeedbackModel.find({ userId })
        .sort({ createdAt: -1 })
        .lean();

    return feedbacks.map(serializeFeedback);
}

export async function getLatestInterviews(
    params: GetLatestInterviewsParams
): Promise<Interview[] | null> {
    const { userId, limit = 20 } = params;

    if (!isValidObjectId(userId)) return null;

    await connectToDatabase();

    const interviews = await InterviewModel.find({
        finalized: true,
        userId: { $ne: userId },
    })
        .sort({ createdAt: -1 })
        .limit(limit)
        .lean();

    return interviews.map(serializeInterview);
}

export async function getInterviewsByUserId(
    userId: string
): Promise<Interview[] | null> {
    if (!isValidObjectId(userId)) return null;

    await connectToDatabase();

    const interviews = await InterviewModel.find({ userId })
        .sort({ createdAt: -1 })
        .lean();

    return interviews.map(serializeInterview);
}
