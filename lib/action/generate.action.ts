"use server";

import { revalidatePath } from "next/cache";

import type { InterviewCategory } from "@/constants/domains";
import { getCurrentUser } from "@/lib/action/auth.action";
import {
    buildSpec,
    createInterview,
    extractCompletedInterview,
    saveConductedInterview,
    type TranscriptMessage,
} from "@/lib/interview-generation";
import { isValidObjectId } from "@/lib/mongodb";

interface GenerateFromTranscriptParams {
    userId: string;
    transcript: TranscriptMessage[];
}

interface GenerateResult {
    success: boolean;
    interviewId?: string;
    questions?: string[];
    error?: string;
}

interface CompleteVoiceInterviewResult extends GenerateResult {
    /**
     * "interviewed" — the candidate was actually interviewed, so the record is
     * ready to be scored. "brief" — the call ended after the setup questions but
     * before any interview question, so there is a definition but no answers.
     */
    mode?: "interviewed" | "brief";
}

/**
 * Turn a finished voice call into a stored interview.
 *
 * The assistant collects the brief and conducts the interview in one call, so
 * everything the app needs is in the transcript by the time it ends. Doing this
 * work here rather than in a Vapi server webhook means it behaves the same on
 * localhost, where /api/vapi/generate is not reachable from Vapi at all.
 *
 * A call that drops part-way through still gets an interview record out of it,
 * so the candidate can take the interview they had just finished describing
 * instead of losing the conversation entirely.
 */
export async function completeVoiceInterview(
    params: GenerateFromTranscriptParams
): Promise<CompleteVoiceInterviewResult> {
    const { userId, transcript } = params;

    try {
        if (!isValidObjectId(userId)) {
            return { success: false, error: "A valid userId is required." };
        }

        // Server actions are public endpoints — only let the signed-in user
        // create interviews for themselves.
        const currentUser = await getCurrentUser();
        if (!currentUser || currentUser.id !== userId) {
            return { success: false, error: "You are not signed in." };
        }

        if (!transcript?.length) {
            return {
                success: false,
                error: "The call ended before anything was said, so there was nothing to save.",
            };
        }

        const { spec, questionsAsked } = await extractCompletedInterview(transcript);

        // Nothing was asked, so there is nothing to score. Fall back to writing
        // the questions the candidate never got to hear, for them to take.
        if (questionsAsked.length === 0) {
            const { interviewId, questions } = await createInterview(spec, userId);

            revalidatePath("/");

            return { success: true, mode: "brief", interviewId, questions };
        }

        const { interviewId } = await saveConductedInterview(
            spec,
            questionsAsked,
            transcript,
            userId
        );

        revalidatePath("/");

        return { success: true, mode: "interviewed", interviewId, questions: questionsAsked };
    } catch (error) {
        console.error("completeVoiceInterview failed:", error);
        return {
            success: false,
            error: error instanceof Error ? error.message : "Failed to save the interview.",
        };
    }
}

interface GenerateFromFormParams {
    userId: string;
    category: InterviewCategory;
    role: string;
    level: string;
    type: string;
    techstack: string;
    amount: number;
}

/**
 * The same generation, driven by typed answers instead of a voice call — the
 * way out when the mic, the Vapi quota or the network is the thing standing
 * between the user and an interview.
 */
export async function generateInterviewFromForm(
    params: GenerateFromFormParams
): Promise<GenerateResult> {
    const { userId, category, role, level, type, techstack, amount } = params;

    try {
        if (!isValidObjectId(userId)) {
            return { success: false, error: "A valid userId is required." };
        }

        const currentUser = await getCurrentUser();
        if (!currentUser || currentUser.id !== userId) {
            return { success: false, error: "You are not signed in." };
        }

        if (!role?.trim()) {
            return { success: false, error: "Please pick or enter the role you are interviewing for." };
        }

        const { interviewId, questions } = await createInterview(
            buildSpec({ category, role, level, type, techstack, amount }),
            userId
        );

        revalidatePath("/");

        return { success: true, interviewId, questions };
    } catch (error) {
        console.error("generateInterviewFromForm failed:", error);
        return {
            success: false,
            error: error instanceof Error ? error.message : "Failed to generate the interview.",
        };
    }
}
