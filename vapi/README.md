# Vapi workflow (optional — not used by the app)

`interview-brief-workflow.json` is a multi-node version of the voice flow behind
the "generate an interview" call — the `type === "generate"` branch in
[Agent.tsx](../components/Agent.tsx).

**The app does not use it.** That branch starts the `briefCollector` assistant
from [constants/index.ts](../constants/index.ts) instead, which is defined in code
and needs nothing but the public web token. A workflow has to be uploaded to the
dashboard first, and an id that is missing from your Vapi account fails the call
with `Couldn't Get Workflow. workflowId ... Does Not Exist` — the whole reason the
inline assistant exists.

Keep this file as a starting point if you'd rather have the flow live in the
dashboard, where its branching and per-node variable extraction can be edited
without a deploy.

## Uploading (only if you want to switch back to a workflow)

Dashboard: <https://dashboard.vapi.ai> → Workflows → Create → import / paste this JSON.

Or via the API, with your **private** key (not the public web token):

```bash
curl -X POST https://api.vapi.ai/workflow \
  -H "Authorization: Bearer $VAPI_PRIVATE_KEY" \
  -H "Content-Type: application/json" \
  -d @vapi/interview-brief-workflow.json
```

Then put the returned `id` in `.env.local` as `NEXT_PUBLIC_VAPI_WORKFLOW_ID` and
pass it as the **4th** argument of `vapi.start()` — a workflow id in the first
position is read as an assistant id and will not resolve:

```ts
await vapi.start(undefined, undefined, undefined, process.env.NEXT_PUBLIC_VAPI_WORKFLOW_ID!, {
    variableValues: { username: userName, userid: userId },
});
```

## Flow

```
greeting ──(tech role)──> tech_details ──┐
    ▲     ──(mba role)──> mba_details  ──┴──> confirm_brief ──> wrap_up ──> end_call
    └────────────(start over)───────────────────┘
```

## Variables

`{{username}}` and `{{userid}}` are supplied by the client in
`workflowOverrides.variableValues`. The nodes extract `role`, `category`, `level`,
`type`, `techstack` and `amount`, using the exact vocabulary in
[constants/domains.ts](../constants/domains.ts) so `buildSpec()` recognises them
without remapping.

## Why no API request node

The workflow could POST the brief to `/api/vapi/generate` itself, but:

- Vapi calls that route from its own servers, so it only works once the app is
  deployed behind a public URL — nothing would generate on localhost.
- `Agent.tsx` already generates from the transcript when the call ends. Adding the
  POST as well would create two interviews per call.
- Vapi fills an `apiRequest` body from the conversation, and `userid` is a Mongo
  ObjectId that is never spoken — it cannot be extracted from the transcript. The
  route would have to read it from a liquid-templated query string instead.

If you do want Vapi to own generation, add an `apiRequest` tool node before
`wrap_up`, change the route to accept `?userid={{userid}}`, and drop the
`generateInterviewFromTranscript` call from `Agent.tsx`.
