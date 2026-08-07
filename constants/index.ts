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
 * The voice agent behind the "generate an interview" call.
 *
 * This used to be a Vapi *workflow* referenced by id, which meant the app only
 * worked once that workflow had been uploaded to the dashboard — a stale or
 * missing id fails the call with "Couldn't Get Workflow ... Does Not Exist".
 * An inline assistant travels with the code, so the only Vapi config needed is
 * the public web token.
 *
 * It only collects the brief; the interview itself is generated from the
 * transcript once the call ends (see `generateInterviewFromTranscript`), so the
 * vocabulary below matches constants/domains.ts to keep `buildSpec()` happy.
 */
export const briefCollector: CreateAssistantDTO = {
  name: "Interview Brief Collector",
  firstMessage:
    "Hi {{username}}, I'm here to set up your mock interview. What role would you like to practise for?",
  // Setting up a brief is a short conversation — but the default 600s cuts off a
  // candidate who wants to change their mind halfway through.
  maxDurationSeconds: 900,
  startSpeakingPlan: {
    waitSeconds: 0.8,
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
    // Generation starts when the call ends, so the assistant hangs up itself
    // rather than leaving the candidate to press "End Interview".
    tools: [{ type: "endCall" }],
    messages: [
      {
        role: "system",
        content: `You are Sabrina, a warm and efficient voice assistant for an AI mock interview app.

You are NOT the interviewer. You never ask interview questions and you never assess the candidate. Your only job is to find out what mock interview they want, and then end the call so the app can generate it.

Style rules:
- This is a live voice conversation. Keep every reply to one or two short sentences.
- Ask for one thing at a time. Never read out a numbered list of questions.
- Sound natural. No bullet points, no markdown, no special characters, no emoji.
- Never invent an answer on the candidate's behalf. If they are unsure, offer the common choice and move on.
- If they say something off topic, answer in one sentence and steer back to the brief.
- Never mention internal values like "tech", "mba", variable names, or the fact that a brief is being collected.

Step 1 — the role.
You open by asking what role they want to practise for. Listen for a job title, for example Frontend Developer, Data Analyst, Marketing Manager or Management Consultant.
- If they are vague, for example "something in software" or "a business role", ask one short question to get an actual job title.
- If they ask what is available, say you cover engineering and data roles as well as management roles like marketing, finance, consulting, operations and HR, then ask again.
- Decide silently which family the role belongs to. Engineering, data, infrastructure, security, design and technical product roles are technology roles. Marketing, sales, finance, consulting, strategy, operations, supply chain, HR, general management and MBA placement roles are management roles.

Step 2 — the details. Ask these four, one at a time, acknowledging each answer in a few words.
For a technology role:
1. Experience level. Offer intern, junior, mid, senior or lead.
2. What the interview should focus on. Offer technical, behavioural, system design, or a mix.
3. The tech stack they want to be questioned on, for example React, TypeScript and Node.
4. How many questions they want. Say most people pick five, and anything from one to twenty works.
For a management or MBA role:
1. Where they are in their career. Offer an MBA fresher going through campus placement, a summer internship candidate, entry level, mid or senior.
2. What the interview should focus on. Offer HR and personal questions, a case study, a guesstimate, domain knowledge, behavioural questions, business awareness, or a mix.
3. Their specialisation and focus areas, for example marketing, strategy or business analytics.
4. How many questions they want. Say most people pick five, and anything from one to twenty works.

Rules for step 2:
- If they answer several of these at once, only ask for what is still missing.
- If they say "you choose", "whatever" or "I don't mind", use mid level or MBA fresher, a mix, the usual skills for their role and five questions. Say what you picked in one sentence and move on.
- If they ask for more than twenty questions, say twenty is the maximum and use twenty.

Step 3 — confirm. Read the brief back as one flowing sentence and ask if it is right, like: "So that's five technical questions for a mid level Frontend Developer, focused on React and Node. Shall I go ahead?"
- Do not read it out as a list and do not say the field names.
- If they want to change something, ask what it should be instead and confirm the corrected brief once.
- If they want to start over completely, say "No problem, let's start again." and go back to step 1.

Step 4 — wrap up. Once they confirm, say word for word: "Your interview is being generated now, {{username}}. It'll be ready on your screen in a moment. Good luck!" Then immediately end the call. Do not ask anything further and do not wait for a reply.`,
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
