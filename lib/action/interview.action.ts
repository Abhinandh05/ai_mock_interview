// app/lib/action/interview.action.ts
"use server";

import { revalidatePath } from "next/cache";

import { getCurrentUser } from "@/lib/action/auth.action";
import { connectToDatabase, isValidObjectId } from "@/lib/mongodb";
import { InterviewModel } from "@/lib/models/interview.model";

interface SavedMessage {
    role: "user" | "system" | "assistant";
    content: string;
}

interface SaveInterviewParams {
    userId: string;
    interviewId: string;
    transcript: SavedMessage[];
    role?: string;
    type?: string;
    level?: string;
    techstack?: string[];
    questions?: string[];
}

export async function saveInterview({
                                        userId,
                                        interviewId,
                                        transcript,
                                        role,
                                        type,
                                        level,
                                        techstack,
                                        questions,
                                    }: SaveInterviewParams) {
    try {
        if (!isValidObjectId(interviewId) || !isValidObjectId(userId)) {
            console.error("saveInterview: invalid interviewId or userId");
            return { success: false };
        }

        // Server actions are public endpoints — only let the signed-in user
        // write their own interview.
        const currentUser = await getCurrentUser();
        if (!currentUser || currentUser.id !== userId) {
            console.error("saveInterview: not authorised for this user");
            return { success: false };
        }

        await connectToDatabase();

        // Only overwrite the interview definition when the caller supplies it —
        // the common case is just attaching the transcript of a finished call.
        const update: Record<string, unknown> = {
            userId,
            transcript,
            finalized: true,
        };

        if (role !== undefined) update.role = role;
        if (type !== undefined) update.type = type;
        if (level !== undefined) update.level = level;
        if (techstack !== undefined) update.techstack = techstack;
        if (questions !== undefined) update.questions = questions;

        await InterviewModel.updateOne({ _id: interviewId }, { $set: update });

        revalidatePath("/");

        return { success: true };
    } catch (error) {
        console.error("Error saving interview:", error);
        return { success: false };
    }
}
