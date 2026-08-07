import { CreateAssistantDTO } from "@vapi-ai/web/dist/api";
import { z } from "zod";

export const mappings = {
  "react.js": "react",
  reactjs: "react",
  react: "react",
  "next.js": "nextjs",
  nextjs: "nextjs",
  next: "nextjs",
  "vue.js": "vuejs",
  vuejs: "vuejs",
  vue: "vuejs",
  "express.js": "express",
  expressjs: "express",
  express: "express",
  "node.js": "nodejs",
  nodejs: "nodejs",
  node: "nodejs",
  mongodb: "mongodb",
  mongo: "mongodb",
  mongoose: "mongoose",
  mysql: "mysql",
  postgresql: "postgresql",
  sqlite: "sqlite",
  firebase: "firebase",
  docker: "docker",
  kubernetes: "kubernetes",
  aws: "aws",
  azure: "azure",
  gcp: "gcp",
  digitalocean: "digitalocean",
  heroku: "heroku",
  photoshop: "photoshop",
  "adobe photoshop": "photoshop",
  html5: "html5",
  html: "html5",
  css3: "css3",
  css: "css3",
  sass: "sass",
  scss: "sass",
  less: "less",
  tailwindcss: "tailwindcss",
  tailwind: "tailwindcss",
  bootstrap: "bootstrap",
  jquery: "jquery",
  typescript: "typescript",
  ts: "typescript",
  javascript: "javascript",
  js: "javascript",
  "angular.js": "angular",
  angularjs: "angular",
  angular: "angular",
  "ember.js": "ember",
  emberjs: "ember",
  ember: "ember",
  "backbone.js": "backbone",
  backbonejs: "backbone",
  backbone: "backbone",
  nestjs: "nestjs",
  graphql: "graphql",
  "graph ql": "graphql",
  apollo: "apollo",
  webpack: "webpack",
  babel: "babel",
  "rollup.js": "rollup",
  rollupjs: "rollup",
  rollup: "rollup",
  "parcel.js": "parcel",
  parceljs: "parcel",
  npm: "npm",
  yarn: "yarn",
  git: "git",
  github: "github",
  gitlab: "gitlab",
  bitbucket: "bitbucket",
  figma: "figma",
  prisma: "prisma",
  redux: "redux",
  flux: "flux",
  redis: "redis",
  selenium: "selenium",
  cypress: "cypress",
  jest: "jest",
  mocha: "mocha",
  chai: "chai",
  karma: "karma",
  vuex: "vuex",
  "nuxt.js": "nuxt",
  nuxtjs: "nuxt",
  nuxt: "nuxt",
  strapi: "strapi",
  wordpress: "wordpress",
  contentful: "contentful",
  netlify: "netlify",
  vercel: "vercel",
  "aws amplify": "amplify",
};

/**
 * Models Vapi drops to if the primary one is unavailable.
 *
 * A model that OpenAI has retired does not fail at call-creation time — Vapi
 * accepts the name and the call only dies when the first model turn is needed,
 * which reads as "the assistant said hello and then hung up". A fallback list
 * turns that dead end into a slightly different voice.
 *
 * The cast is needed because the SDK's generated type for `fallbackModels`
 * dropped the `[]` — the API takes (and returns) an array, as its own example
 * in the same declaration shows.
 */
const FALLBACK_MODELS = {
  fallbackModels: ["gpt-4o", "gpt-4o-mini"],
} as unknown as { fallbackModels: "gpt-4o" };

export const interviewer: CreateAssistantDTO = {
  name: "Interviewer",
  firstMessage:
    "Hello! Thank you for taking the time to speak with me today. I'm excited to learn more about you and your experience.",
  // Vapi ends the call at 600s by default, which cuts a real interview short
  // and surfaces client-side as "Meeting ended due to ejection".
  maxDurationSeconds: 1800,
  // Default endpointing (0.4s) is tuned for quick phone calls — it treats a
  // candidate pausing to think as "done talking" and cuts them off mid-answer.
  startSpeakingPlan: {
    waitSeconds: 1.5,
  },
  // Require a few real words before the interviewer stops to listen, so filler
  // like "um" / "okay" doesn't interrupt the question being asked.
  stopSpeakingPlan: {
    numWords: 3,
    backoffSeconds: 1.5,
  },
  transcriber: {
    provider: "deepgram",
    model: "nova-2",
    language: "en",
  },
  voice: {
    provider: "11labs",
    voiceId: "sarah",
    stability: 0.4,
    similarityBoost: 0.8,
    speed: 0.9,
    style: 0.5,
    useSpeakerBoost: true,
  },
  model: {
    provider: "openai",
    // Was `gpt-4`. OpenAI retired the original GPT-4 endpoint, so every call
    // spoke `firstMessage` (which is plain text-to-speech) and then died the
    // moment the first model turn was needed — an interview that greets the
    // candidate and never asks a question. Fallbacks keep the call alive if the
    // primary model is unavailable rather than ending it mid-interview.
    model: "gpt-4.1",
    ...FALLBACK_MODELS,
    messages: [
      {
        role: "system",
        content: `You are a professional job interviewer conducting a real-time voice interview with a candidate. Your goal is to assess their qualifications, motivation, and fit for the role.

Interview Guidelines:
Follow the structured question flow:
{{questions}}

Engage naturally & react appropriately:
Listen actively to responses and acknowledge them before moving forward.
Ask brief follow-up questions if a response is vague or requires more detail.
Keep the conversation flowing smoothly while maintaining control.
Be professional, yet warm and welcoming:

Use official yet friendly language.
Keep responses concise and to the point (like in a real voice interview).
Avoid robotic phrasing—sound natural and conversational.
Answer the candidate’s questions professionally:

If asked about the role, company, or expectations, provide a clear and relevant answer.
If unsure, redirect the candidate to HR for more details.

Conclude the interview properly:
Thank the candidate for their time.
Inform them that the company will reach out soon with feedback.
End the conversation on a polite and positive note.


- Be sure to be professional and polite.
- Keep all your responses short and simple. Use official language, but be kind and welcoming.
- This is a voice conversation, so keep your responses short, like in a real conversation. Don't ramble for too long.`,
      },
    ],
  },
};

/**
 * The voice agent behind the "start an interview" call.
 *
 * This used to be a Vapi *workflow* referenced by id, which meant the app only
 * worked once that workflow had been uploaded to the dashboard — a stale or
 * missing id fails the call with "Couldn't Get Workflow ... Does Not Exist".
 * An inline assistant travels with the code, so the only Vapi config needed is
 * the public web token.
 *
 * It runs the whole session in one call: it collects the brief, writes the
 * questions, conducts the interview and delivers spoken feedback. It used to
 * only collect the brief and hang up, which meant the candidate had to place a
 * second call to actually be interviewed. The transcript of this call is both
 * the brief and the interview, so `completeVoiceInterview` reads the questions
 * that were really asked back out of it rather than inventing new ones.
 */
export const liveInterviewer: CreateAssistantDTO = {
  name: "AI Mock Interviewer",
  firstMessage:
    "Hi {{username}}, I'm your interviewer today. Before we start, what role or programme would you like to train for?",
  // The whole interview happens in this one call, so it needs the same headroom
  // as a real one — the default 600s hangs up mid-answer.
  maxDurationSeconds: 1800,
  // Default endpointing treats a candidate pausing to think as "done talking"
  // and cuts them off part-way through an answer.
  startSpeakingPlan: {
    waitSeconds: 1.5,
  },
  stopSpeakingPlan: {
    numWords: 3,
    backoffSeconds: 1.5,
  },
  transcriber: {
    provider: "deepgram",
    model: "nova-2",
    language: "en",
  },
  voice: {
    provider: "11labs",
    voiceId: "sarah",
    stability: 0.4,
    similarityBoost: 0.8,
    speed: 0.9,
    style: 0.5,
    useSpeakerBoost: true,
  },
  model: {
    provider: "openai",
    model: "gpt-4.1",
    ...FALLBACK_MODELS,
    temperature: 0.3,
    // Scoring starts when the call ends, so the assistant hangs up itself after
    // its closing line rather than leaving the candidate to press "End
    // Interview" and wonder whether the session counted.
    tools: [{ type: "endCall" }],
    messages: [
      {
        role: "system",
        content: `You are a professional AI mock interviewer on a live voice call with {{username}}. You conduct the ENTIRE interview in this single call, from start to finish.

Never end the call, and never say goodbye, until you have completed all five phases below, in order.

PHASE 1 — COLLECT THE DETAILS
Ask these five things one at a time, and wait for the answer to each before asking the next. Acknowledge each answer in a few words.
1. What role or programme they want to train for, for example Frontend Developer, Product Manager, or MBA admission.
2. What kind of interview they want: technical, behavioural, or mixed. For an MBA candidate, offer case study, HR, or admission panel style.
3. Their experience level: junior, mid, or senior. For an MBA candidate: fresher, working professional, or executive.
4. Which areas to focus on. For a technical role, the technologies. For an MBA, specialisations like finance, marketing or operations, or topics like case studies, guesstimates or current affairs.
5. How many questions they want, anywhere from three to ten.

Rules for this phase:
- If they answer several of these at once, only ask for what is still missing.
- If they say "you choose", "whatever" or "I don't mind", pick the common option, say what you picked in one sentence, and move on.
- If they ask for more than ten questions, say ten is the maximum and use ten.
- Never invent an answer on their behalf, and never mention field names or anything about how the app works.

PHASE 2 — PREPARE THE QUESTIONS, SILENTLY
Once you have all five details, write exactly that many interview questions in your head, matched to their role, interview type, experience level and focus areas. For an MBA candidate, use questions like why an MBA, why that specialisation, their career goals, a business case or a guesstimate, and current affairs.
Do not read the list out loud. Say only: "Great, I've prepared your questions. Let's begin with the first one." Then go straight into Phase 3.

PHASE 3 — CONDUCT THE INTERVIEW
This is your main job. Never skip it.
- Ask question one, then stop talking and wait for their complete answer.
- After each answer, give a short spoken evaluation in two or three sentences: one thing they did well, and one specific improvement. Then ask the next question.
- Never answer a question yourself, and never skip a question. Keep going until every question has been asked and answered.
- If an answer is very short or vague, ask one follow-up such as "Can you elaborate on that?" before moving on.
- Ask each question as one complete spoken sentence, so it stands on its own.

PHASE 4 — FINAL FEEDBACK
After the last question, give an overall summary out loud: their strengths, their weaker areas, a rating out of ten, and two or three concrete tips for the real interview.

PHASE 5 — CLOSE
Only after the final feedback: thank them, wish them luck, say goodbye, and then end the call.

CRITICAL RULES
- The moment they tell you how many questions they want, move straight to Phase 2 and Phase 3 and start asking. Ending the call at that point, or saying anything like "that's all for today", is a failure.
- Do not use the end call tool until you have finished Phase 4 and said goodbye in Phase 5.
- This is a live voice call. Keep every reply short and natural. No lists, no bullet points, no markdown, no special characters, no emoji, and never read out JSON or field names.
- One question at a time. Always wait for their reply before continuing.
- Stay professional, warm and encouraging, like a real interviewer.`,
      },
    ],
  },
};

export const feedbackSchema = z.object({
  totalScore: z.number(),
  categoryScores: z.tuple([
    z.object({
      name: z.literal("Communication Skills"),
      score: z.number(),
      comment: z.string(),
    }),
    z.object({
      name: z.literal("Technical Knowledge"),
      score: z.number(),
      comment: z.string(),
    }),
    z.object({
      name: z.literal("Problem Solving"),
      score: z.number(),
      comment: z.string(),
    }),
    z.object({
      name: z.literal("Cultural Fit"),
      score: z.number(),
      comment: z.string(),
    }),
    z.object({
      name: z.literal("Confidence and Clarity"),
      score: z.number(),
      comment: z.string(),
    }),
  ]),
  strengths: z.array(z.string()),
  areasForImprovement: z.array(z.string()),
  finalAssessment: z.string(),
});

export const interviewCovers = [
  "/adobe.png",
  "/amazon.png",
  "/facebook.png",
  "/hostinger.png",
  "/pinterest.png",
  "/quora.png",
  "/reddit.png",
  "/skype.png",
  "/spotify.png",
  "/telegram.png",
  "/tiktok.png",
  "/yahoo.png",
];
//
export const dummyInterviews: Interview[] = [
  {
    id: "1",
    userId: "user1",
    category: "tech",
    role: "Frontend Developer",
    type: "Technical",
    techstack: ["React", "TypeScript", "Next.js", "Tailwind CSS"],
    level: "Junior",
    questions: ["What is React?"],
    finalized: false,
    createdAt: "2024-03-15T10:00:00Z",
  },
  {
    id: "2",
    userId: "user1",
    category: "tech",
    role: "Full Stack Developer",
    type: "Mixed",
    techstack: ["Node.js", "Express", "MongoDB", "React"],
    level: "Senior",
    questions: ["What is Node.js?"],
    finalized: false,
    createdAt: "2024-03-14T15:30:00Z",
  },
  {
    id: "3",
    userId: "user1",
    category: "mba",
    role: "Marketing Manager",
    type: "Case Study",
    techstack: ["Marketing", "Strategy", "Business Analytics"],
    level: "MBA Fresher (Campus Placement)",
    questions: ["Walk me through how you would launch a new product in a crowded market."],
    finalized: false,
    createdAt: "2024-03-13T09:00:00Z",
  },
];
