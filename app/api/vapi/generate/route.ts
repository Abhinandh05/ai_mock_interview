import {
    clampAmount,
    createInterview,
    normalizeTechstack,
} from "@/lib/interview-generation";
import { isValidObjectId } from "@/lib/mongodb";

export async function GET() {
    return Response.json({ success: true, data: "Thank you!" }, { status: 200 });
}

/**
 * Called by the Vapi workflow once it has collected the interview brief.
 *
 * Vapi calls this from its own servers, so it only reaches the app when the app
 * is deployed behind a public URL. The in-app path
 * (generateInterviewFromTranscript) covers local development and shares the
 * same generation code.
 */
export async function POST(request: Request) {
    try {
        const body = await request.json().catch(() => null);

        if (!body || typeof body !== "object") {
            return Response.json(
                { success: false, error: "A JSON body is required" },
                { status: 400 }
            );
        }

        const { type, role, level, techstack, amount, userid } = body as Record<
            string,
            unknown
        >;

        const userId = typeof userid === "string" ? userid : "";

        if (!isValidObjectId(userId)) {
            return Response.json(
                { success: false, error: "A valid userid is required" },
                { status: 400 }
            );
        }

        if (typeof role !== "string" || !role.trim()) {
            return Response.json(
                { success: false, error: "A role is required" },
                { status: 400 }
            );
        }

        const { interviewId, questions } = await createInterview(
            {
                role: role.trim(),
                level: typeof level === "string" && level.trim() ? level.trim() : "Mid",
                type: typeof type === "string" && type.trim() ? type.trim() : "Mixed",
                techstack: normalizeTechstack(techstack).length
                    ? normalizeTechstack(techstack)
                    : ["General"],
                amount: clampAmount(amount),
            },
            userId
        );

        return Response.json({ success: true, interviewId, questions }, { status: 200 });
    } catch (error) {
        console.error("Interview generation failed:", error);
        const message = error instanceof Error ? error.message : "Internal error";
        return Response.json({ success: false, error: message }, { status: 500 });
    }
}
