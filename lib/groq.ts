import { createGroq } from "@ai-sdk/groq";

/** Groq console -> API Keys. https://console.groq.com/keys */
const groq = createGroq({
    apiKey: process.env.GROQ_API_KEY,
});

const DEFAULT_MODEL = "llama-3.3-70b-versatile";

/**
 * Single place to pick the Groq model, overridable per-environment with
 * GROQ_MODEL (e.g. "llama-3.1-8b-instant" for cheaper/faster runs).
 */
export function groqModel(model: string = process.env.GROQ_MODEL || DEFAULT_MODEL) {
    if (!process.env.GROQ_API_KEY) {
        throw new Error(
            "GROQ_API_KEY is not set. Add it to .env.local (see .env.example)."
        );
    }

    return groq(model);
}

export default groq;
