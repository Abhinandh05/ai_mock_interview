import { generateObject, generateText } from "ai";
import { z } from "zod";

import {
    getDomain,
    inferCategoryFromRole,
    normalizeCategory,
    type InterviewCategory,
} from "@/constants/domains";
import { groqModel } from "@/lib/groq";
import { InterviewModel } from "@/lib/models/interview.model";
import { connectToDatabase } from "@/lib/mongodb";
import { getRandomInterviewCover } from "@/lib/utils";

export const MIN_QUESTIONS = 1;
export const MAX_QUESTIONS = 20;
const DEFAULT_QUESTIONS = 5;

export interface InterviewSpec {
    category: InterviewCategory;
    role: string;
    level: string;
    type: string;
    /** Tech stack for a tech role, specialisation for an MBA one. */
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

const VOICE_RULES = `Please return only the questions, without any additional text.
Every question must be a single spoken sentence that an interviewer can read out loud.
The questions are going to be read by a voice assistant so do not use "/" or "*" or any other special characters which might break the voice assistant.
Return the questions formatted like this:
["Question 1", "Question 2", "Question 3"]`;

function techPrompt(spec: InterviewSpec): string {
    return `Prepare questions for a job interview.
The job role is ${spec.role}.
The job experience level is ${spec.level}.
The tech stack used in the job is: ${spec.techstack.join(", ")}.
The questions should lean towards this style: ${spec.type}.
The amount of questions required is: ${spec.amount}.
${VOICE_RULES}

Thank you! <3
`;
}

/** What each MBA focus actually asks for, so a picked focus is honoured. */
const MBA_STYLES: Record<string, string> = {
    "hr and personal":
        "HR and personal questions such as why this role, why an MBA, strengths and weaknesses, and career goals",
    "case study":
        "case study questions about a realistic business problem the candidate must structure out loud, such as falling profitability, a market entry, or a pricing decision",
    guesstimate:
        "guesstimate questions that ask the candidate to estimate a market size or a number from first principles",
    "domain knowledge":
        "domain knowledge questions on the candidate's specialisation, using the concepts and frameworks that specialisation is known for",
    behavioural:
        "behavioural and situational questions about leadership, teamwork, conflict, and handling pressure",
    "business awareness":
        "business awareness questions about current industry trends and recent developments relevant to the role",
};

/**
 * MBA interviews are not a tech interview with the words swapped out.
 *
 * A placement panel moves between "why MBA", a domain question on the
 * candidate's specialisation, a case or a guesstimate, and a situational
 * question — so the prompt names those styles explicitly instead of asking for
 * "technical" questions about a stack the role does not have.
 */
function mbaPrompt(spec: InterviewSpec): string {
    const chosen = MBA_STYLES[spec.type.trim().toLowerCase()];

    const styleInstruction = chosen
        ? `Every question must be in the ${spec.type} style, meaning ${chosen}.`
        : `Spread the questions across the styles a real MBA panel uses:\n${Object.values(
              MBA_STYLES
          )
              .map((style) => `- Ask ${style}.`)
              .join("\n")}`;

    return `Prepare questions for an MBA placement or management job interview.
The job role is ${spec.role}.
The candidate's experience level is ${spec.level}.
The candidate's specialisation and focus areas are: ${spec.techstack.join(", ")}.
The amount of questions required is: ${spec.amount}.

${styleInstruction}

Ground the questions in the role and specialisation above rather than asking generic questions.
Keep every question answerable in a spoken conversation, with no exhibits, tables or figures to read.
${VOICE_RULES}
`;
}

export async function generateInterviewQuestions(spec: InterviewSpec): Promise<string[]> {
    const { text } = await generateText({
        model: groqModel(),
        prompt: spec.category === "mba" ? mbaPrompt(spec) : techPrompt(spec),
    });

    const questions = parseQuestions(text);

    if (!questions.length) {
        console.error("Groq returned no usable questions. Raw output:", text);
        throw new Error("The model did not return any questions. Please try again.");
    }

    return questions.slice(0, spec.amount);
}

export interface RawSpecInput {
    category?: unknown;
    role?: unknown;
    level?: unknown;
    type?: unknown;
    techstack?: unknown;
    amount?: unknown;
}

const asText = (value: unknown) => (typeof value === "string" ? value.trim() : "");

/**
 * Fill in a complete spec from whatever the caller supplied.
 *
 * The form, the Vapi webhook and the transcript extractor all arrive with the
 * same fields half-filled, and the defaults differ per domain — an MBA
 * interview should not fall back to "Mid" and a tech stack of "General".
 */
export function buildSpec(input: RawSpecInput): InterviewSpec {
    const role = asText(input.role);
    const category = asText(input.category)
        ? normalizeCategory(input.category)
        : inferCategoryFromRole(role);

    const domain = getDomain(category);
    const techstack = normalizeTechstack(input.techstack);

    return {
        category,
        role: role || domain.defaultRole,
        level: asText(input.level) || domain.defaultLevel,
        type: asText(input.type) || domain.defaultType,
        techstack: techstack.length
            ? techstack
            : [category === "mba" ? "General Management" : "General"],
        amount: clampAmount(input.amount),
    };
}

const specSchema = z.object({
    category: z
        .string()
        .describe(
            "Either \"mba\" for MBA, management, marketing, finance, HR, operations or consulting roles, or \"tech\" for engineering, data and product roles. Empty string if unclear."
        ),
    role: z.string().describe("The job role, e.g. Frontend Developer or Marketing Manager. Empty string if never stated."),
    level: z.string().describe("Experience level, e.g. Junior, Mid, Senior. Empty string if never stated."),
    type: z
        .string()
        .describe("Interview focus: technical, behavioural or mixed. Empty string if never stated."),
    techstack: z
        .array(z.string())
        .describe(
            "Technologies for a tech role, e.g. [\"React\",\"Node\"], or the specialisation for an MBA role, e.g. [\"Marketing\",\"Strategy\"]. Empty array if none."
        ),
    amount: z.number().describe("How many questions were requested. 0 if never stated."),
});

export interface CompletedInterview {
    spec: InterviewSpec;
    /** The questions the interviewer actually asked, in order. Empty if it never got that far. */
    questionsAsked: string[];
}

const completedSchema = specSchema.extend({
    questionsAsked: z
        .array(z.string())
        .describe(
            "Every interview question the interviewer actually put to the candidate, in the order asked, worded as it was spoken. Exclude the setup questions about which role, level, focus or how many questions they wanted, and exclude follow-ups like \"can you elaborate\". Empty array if the interviewer never started asking interview questions."
        ),
});

/**
 * Read a finished single-call session back out of its transcript.
 *
 * The interviewer collects the brief *and* runs the interview in one call, so
 * the transcript holds both. The questions have to be recovered rather than
 * regenerated: asking the model for a fresh set would store questions the
 * candidate was never asked, and the feedback page would then show an interview
 * that does not match the answers it is scoring.
 */
export async function extractCompletedInterview(
    transcript: TranscriptMessage[]
): Promise<CompletedInterview> {
    const conversation = transcript
        .map((message) => `${message.role}: ${message.content}`)
        .join("\n");

    const { object } = await generateObject({
        model: groqModel(),
        schema: completedSchema,
        // Groq exposes JSON mode rather than tool-based structured outputs.
        mode: "json",
        system:
            "You read the transcript of a mock interview and report what was actually said. Only report what really happened in the transcript. Never invent details and never write questions that were not asked.",
        prompt: `Here is the transcript of a mock interview call. The interviewer first asked the candidate what interview they wanted, then conducted that interview.

${conversation}

Report the interview parameters the candidate asked for, and the interview questions the interviewer actually asked them.`,
    });

    const questionsAsked = object.questionsAsked
        .map((question) => cleanQuestion(String(question)))
        .filter(Boolean);

    return {
        spec: buildSpec({
            category: object.category,
            role: object.role,
            level: object.level,
            type: object.type,
            techstack: object.techstack,
            // The count the candidate asked for is less reliable than the
            // number that were really asked once the interview has happened.
            amount: questionsAsked.length || object.amount || DEFAULT_QUESTIONS,
        }),
        questionsAsked,
    };
}

/** Store an interview whose questions are already known, with its transcript. */
export async function saveConductedInterview(
    spec: InterviewSpec,
    questions: string[],
    transcript: TranscriptMessage[],
    userId: string
): Promise<{ interviewId: string }> {
    await connectToDatabase();

    const interview = await InterviewModel.create({
        category: spec.category,
        role: spec.role,
        type: spec.type,
        level: spec.level,
        techstack: spec.techstack,
        questions,
        transcript,
        userId,
        finalized: true,
        coverImage: getRandomInterviewCover(),
    });

    return { interviewId: String(interview._id) };
}

/** Generate the questions for a spec and store the interview against a user. */
export async function createInterview(
    spec: InterviewSpec,
    userId: string
): Promise<{ interviewId: string; questions: string[] }> {
    const questions = await generateInterviewQuestions(spec);

    await connectToDatabase();

    const interview = await InterviewModel.create({
        category: spec.category,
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
