"use server";

import { revalidatePath } from "next/cache";

import { getCurrentUser } from "@/lib/action/auth.action";
import {
    createInterview,
    extractInterviewSpec,
    clampAmount,
    normalizeTechstack,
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

/**
 * Build an interview out of a finished "generate" voice call.
 *
 * The Vapi workflow can only reach /api/vapi/generate when the app is deployed
 * behind a public URL, so on localhost nothing was ever generated. Doing the
 * work here means the browser drives it directly after the call ends, which
 * works the same in dev and in production.
 */
export async function generateInterviewFromTranscript(
    params: GenerateFromTranscriptParams
): Promise<GenerateResult> {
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
                error: "The call ended before anything was said, so there was nothing to generate from.",
            };
        }

        const spec = await extractInterviewSpec(transcript);
        const { interviewId, questions } = await createInterview(spec, userId);

        revalidatePath("/");

        return { success: true, interviewId, questions };
    } catch (error) {
        console.error("generateInterviewFromTranscript failed:", error);
        return {
            success: false,
            error: error instanceof Error ? error.message : "Failed to generate the interview.",
        };
    }
}

interface GenerateFromFormParams {
    userId: string;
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
    const { userId, role, level, type, techstack, amount } = params;

    try {
        if (!isValidObjectId(userId)) {
            return { success: false, error: "A valid userId is required." };
        }

        const currentUser = await getCurrentUser();
        if (!currentUser || currentUser.id !== userId) {
            return { success: false, error: "You are not signed in." };
        }

        if (!role?.trim()) {
            return { success: false, error: "Please enter the role you are interviewing for." };
        }

        const { interviewId, questions } = await createInterview(
            {
                role: role.trim(),
                level: level?.trim() || "Mid",
                type: type?.trim() || "Mixed",
                techstack: normalizeTechstack(techstack).length
                    ? normalizeTechstack(techstack)
                    : ["General"],
                amount: clampAmount(amount),
            },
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
