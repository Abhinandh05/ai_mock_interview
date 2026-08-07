import { generateObject, generateText } from "ai";
import { z } from "zod";

import { groqModel } from "@/lib/groq";
import { InterviewModel } from "@/lib/models/interview.model";
import { connectToDatabase } from "@/lib/mongodb";
import { getRandomInterviewCover } from "@/lib/utils";

export const MIN_QUESTIONS = 1;
export const MAX_QUESTIONS = 20;
const DEFAULT_QUESTIONS = 5;

export interface InterviewSpec {
    role: string;
    level: string;
    type: string;
    techstack: string[];
    amount: number;
}

export interface TranscriptMessage {
    role: string;
    content: string;
}

/** Accepts "React, Node" or ["React","Node"] — Vapi sends whichever the model felt like. */
export function normalizeTechstack(techstack: unknown): string[] {
    const list = Array.isArray(techstack)
        ? techstack
        : typeof techstack === "string"
            ? techstack.split(",")
            : [];

    return list
        .map((item) => String(item).trim())
        .filter(Boolean);
}

export function clampAmount(amount: unknown): number {
    const parsed = Number(amount);
    if (!Number.isFinite(parsed)) return DEFAULT_QUESTIONS;
    return Math.min(MAX_QUESTIONS, Math.max(MIN_QUESTIONS, Math.round(parsed)));
}

/**
 * Turn whatever the model returned into a list of questions.
 *
 * Groq usually returns a clean JSON array, but a stray sentence or a ```json
 * fence around it would make a bare JSON.parse throw and lose an otherwise
 * perfectly good set of questions — so fall back to reading it line by line.
 */
export function parseQuestions(raw: string): string[] {
    const text = raw.replace(/```(?:json)?/gi, "").trim();

    const start = text.indexOf("[");
    const end = text.lastIndexOf("]");

    if (start !== -1 && end > start) {
        try {
            const parsed = JSON.parse(text.slice(start, end + 1));
            if (Array.isArray(parsed)) {
                const questions = parsed.map((q) => cleanQuestion(String(q))).filter(Boolean);
                if (questions.length) return questions;
            }
        } catch {
            // Fall through to the line-based reading below.
        }
    }

    return text
        .split("\n")
        .map((line) => cleanQuestion(line))
        .filter((line) => line.length > 0 && line.includes(" "));
}

/** Strip list markers, quotes and the characters that trip up the voice assistant. */
function cleanQuestion(question: string): string {
    return question
        .replace(/^\s*[-*\d.)\]]+\s*/, "")
        .replace(/^["'`]+|["'`,]+$/g, "")
        .replace(/[*/]/g, "")
        .trim();
}

export async function generateInterviewQuestions(spec: InterviewSpec): Promise<string[]> {
    const { text } = await generateText({
        model: groqModel(),
        prompt: `Prepare questions for a job interview.
The job role is ${spec.role}.
The job experience level is ${spec.level}.
The tech stack used in the job is: ${spec.techstack.join(", ")}.
The focus between behavioural and technical questions should lean towards: ${spec.type}.
The amount of questions required is: ${spec.amount}.
Please return only the questions, without any additional text.
The questions are going to be read by a voice assistant so do not use "/" or "*" or any other special characters which might break the voice assistant.
Return the questions formatted like this:
["Question 1", "Question 2", "Question 3"]

Thank you! <3
`,
    });

    const questions = parseQuestions(text);

    if (!questions.length) {
        console.error("Groq returned no usable questions. Raw output:", text);
        throw new Error("The model did not return any questions. Please try again.");
    }

    return questions.slice(0, spec.amount);
}

const specSchema = z.object({
    role: z.string().describe("The job role, e.g. Frontend Developer. Empty string if never stated."),
    level: z.string().describe("Experience level, e.g. Junior, Mid, Senior. Empty string if never stated."),
    type: z
        .string()
        .describe("Interview focus: technical, behavioural or mixed. Empty string if never stated."),
    techstack: z
        .array(z.string())
        .describe("Technologies mentioned for the role, e.g. [\"React\",\"Node\"]. Empty array if none."),
    amount: z.number().describe("How many questions were requested. 0 if never stated."),
});

/**
 * Read the interview brief back out of the voice call.
 *
 * The Vapi workflow collects role / level / stack / count by talking to the
 * candidate, so the answers only exist as transcript lines by the time the call
 * ends. Anything the candidate never said falls back to a sensible default
 * rather than failing the whole generation.
 */
export async function extractInterviewSpec(
    transcript: TranscriptMessage[]
): Promise<InterviewSpec> {
    const conversation = transcript
        .map((message) => `${message.role}: ${message.content}`)
        .join("\n");

    const { object } = await generateObject({
        model: groqModel(),
        schema: specSchema,
        // Groq exposes JSON mode rather than tool-based structured outputs.
        mode: "json",
        system:
            "You extract the parameters of a mock interview from a conversation transcript. Only report what the candidate actually said. Never invent details.",
        prompt: `Here is the transcript of a call where an assistant asked a candidate what mock interview they want:

${conversation}

Extract the interview parameters the candidate asked for.`,
    });

    return {
        role: object.role?.trim() || "Software Developer",
        level: object.level?.trim() || "Mid",
        type: object.type?.trim() || "Mixed",
        techstack: normalizeTechstack(object.techstack).length
            ? normalizeTechstack(object.techstack)
            : ["General"],
        amount: object.amount ? clampAmount(object.amount) : DEFAULT_QUESTIONS,
    };
}

/** Generate the questions for a spec and store the interview against a user. */
export async function createInterview(
    spec: InterviewSpec,
    userId: string
): Promise<{ interviewId: string; questions: string[] }> {
    const questions = await generateInterviewQuestions(spec);

    await connectToDatabase();

    const interview = await InterviewModel.create({
        role: spec.role,
        type: spec.type,
        level: spec.level,
        techstack: spec.techstack,
        questions,
        userId,
        finalized: true,
        coverImage: getRandomInterviewCover(),
    });

    return { interviewId: String(interview._id), questions };
}
