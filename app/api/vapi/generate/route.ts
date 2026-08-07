import { generateText } from "ai";

import { groqModel } from "@/lib/groq";
import { getRandomInterviewCover } from "@/lib/utils";
import { connectToDatabase, isValidObjectId } from "@/lib/mongodb";
import { InterviewModel } from "@/lib/models/interview.model";

export async function GET() {
    return Response.json({ success: true, data: "Thank you!" }, { status: 200 });
}

export async function POST(request: Request) {
    const { type, role, level, techstack, amount, userid } = await request.json();

    try {
        if (!isValidObjectId(userid)) {
            return Response.json(
                { success: false, error: "A valid userid is required" },
                { status: 400 }
            );
        }

        const { text: questions } = await generateText({
            model: groqModel(),
            prompt: `Prepare questions for a job interview.
The job role is ${role}.
The job experience level is ${level}.
The tech stack used in the job is: ${techstack}.
The focus between behavioural and technical questions should lean towards: ${type}.
The amount of questions required is: ${amount}.
Please return only the questions, without any additional text.
The questions are going to be read by a voice assistant so do not use "/" or "*" or any other special characters which might break the voice assistant.
Return the questions formatted like this:
["Question 1", "Question 2", "Question 3"]

Thank you! <3
`,
        });

        let parsedQuestions: string[];

        try {
            // Models sometimes wrap the array in prose or a code fence — pull out
            // the array before parsing.
            const jsonArray = questions.slice(
                questions.indexOf("["),
                questions.lastIndexOf("]") + 1
            );
            parsedQuestions = JSON.parse(jsonArray);
        } catch {
            console.error("Failed to parse Groq output:", questions);
            throw new Error("Invalid question format from Groq.");
        }

        await connectToDatabase();

        await InterviewModel.create({
            role,
            type,
            level,
            techstack:
                typeof techstack === "string"
                    ? techstack.split(",").map((item: string) => item.trim())
                    : techstack,
            questions: parsedQuestions,
            userId: userid,
            finalized: true,
            coverImage: getRandomInterviewCover(),
        });

        return Response.json({ success: true }, { status: 200 });
    } catch (error) {
        console.error("Interview generation failed:", error);
        const message = error instanceof Error ? error.message : "Internal error";
        return Response.json({ success: false, error: message }, { status: 500 });
    }
}
