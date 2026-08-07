"use client";

import Image from "next/image";
import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

import { Mic, MicOff, PhoneOff, SendHorizonal } from "lucide-react";
import { toast } from "sonner";

import { cn } from "@/lib/utils";
import { vapi } from "@/lib/vapi.sdk";
import { liveInterviewer, interviewer } from "@/constants";

import { saveInterview } from "@/lib/action/interview.action";
import { createFeedback } from "@/lib/action/general.action";
import { completeVoiceInterview } from "@/lib/action/generate.action";

// Vapi keeps streaming final transcript lines for a moment after the call ends.
// Wait for the tail to arrive before generating, otherwise the last thing the
// candidate said is missing from the brief.
const TRANSCRIPT_SETTLE_MS = 1500;

enum CallStatus {
    INACTIVE = "INACTIVE",
    CONNECTING = "CONNECTING",
    ACTIVE = "ACTIVE",
    FINISHED = "FINISHED",
}

interface SavedMessage {
    role: "user" | "system" | "assistant";
    content: string;
}

// The Vapi SDK rejects with the raw fetch Response when the API refuses a call,
// and a Response has no enumerable properties — logging it prints a bare "{}"
// and hides the actual reason (bad key, no credit, invalid assistant). Walk the
// nested payload for the first human-readable string it carries.
const describeError = (error: unknown): string => {
    if (error instanceof Error) return error.message;
    if (typeof error === "string") return error;

    if (error && typeof error === "object") {
        const fields = error as Record<string, unknown>;

        for (const key of ["message", "errorMsg", "error"]) {
            const value = fields[key];
            if (typeof value === "string" && value) return value;

            if (value && typeof value === "object") {
                const nested = describeError(value);
                if (nested) return nested;
            }
        }
    }

    return "";
};

/**
 * Turn a Vapi `endedReason` into something the candidate can act on.
 *
 * Vapi ends the call server-side and the browser only sees Daily tearing the
 * room down ("Meeting ended due to ejection"), which describes the symptom and
 * never the cause. The reason codes below are the ones that end a call before
 * anything useful is said.
 */
const explainEndedReason = (reason: string): string => {
    if (/assistant-not-valid|assistant-not-provided/.test(reason)) {
        return "The voice assistant configuration was rejected by Vapi.";
    }
    if (/openai|llm/.test(reason)) {
        return "The language model behind the call failed — check the OpenAI usage and spend limits on your Vapi account.";
    }
    if (/eleven-?labs|voice/.test(reason)) {
        return "The voice provider failed — check your ElevenLabs quota on your Vapi account.";
    }
    if (/deepgram|transcriber/.test(reason)) {
        return "The transcriber failed, so nothing you said was captured.";
    }
    if (/exceeded-max-duration/.test(reason)) {
        return "The call hit its maximum duration.";
    }
    if (/silence-timed-out|customer-did-not-give-microphone-permission/.test(reason)) {
        return "The call ended because no speech was heard — check that your microphone is working.";
    }
    if (/pipeline-error/.test(reason)) {
        return "A provider in the voice pipeline failed mid-call.";
    }
    return "";
};

/**
 * Claim the microphone before handing the call to Vapi.
 *
 * If the browser will not give up the mic, Daily fails to join and the call is
 * torn down as a bare "Meeting has ended" — no error, no transcript, nothing
 * generated. Asking first turns that dead end into a specific message.
 */
const checkMicrophone = async (): Promise<string> => {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
        return "This browser will not share the microphone. Voice calls need HTTPS or localhost.";
    }

    try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        // Vapi opens its own stream — holding this one keeps the device busy.
        stream.getTracks().forEach((track) => track.stop());
        return "";
    } catch (error) {
        const name = error instanceof DOMException ? error.name : "";

        if (name === "NotAllowedError") {
            return "Microphone access was blocked. Allow it in your browser's address bar, then try again.";
        }
        if (name === "NotFoundError") {
            return "No microphone was found. Plug one in and try again.";
        }
        if (name === "NotReadableError") {
            return "Your microphone is already in use by another app. Close it and try again.";
        }

        return describeError(error) || "Could not access your microphone.";
    }
};

const Agent = ({
                   userName,
                   userId,
                   interviewId,
                   feedbackId,
                   type,
                   questions,
               }: AgentProps) => {
    const router = useRouter();
    const [callStatus, setCallStatus] = useState<CallStatus>(CallStatus.INACTIVE);
    const [messages, setMessages] = useState<SavedMessage[]>([]);
    const [isSpeaking, setIsSpeaking] = useState(false);
    const [lastMessage, setLastMessage] = useState<string>("");

    const [callEnded, setCallEnded] = useState(false);
    // What the app is doing after the call ends — generation takes a few
    // seconds, and a blank screen in that gap reads as "nothing happened".
    const [statusNote, setStatusNote] = useState("");

    // Interim transcript, so the candidate sees their words land while speaking
    // instead of staring at a frozen panel until the sentence is finalised.
    const [partialTranscript, setPartialTranscript] = useState("");
    const [micLevel, setMicLevel] = useState(0);
    const [isMuted, setIsMuted] = useState(false);
    const [typedInput, setTypedInput] = useState("");

    // The save effect re-runs on every incoming message; without this guard a
    // transcript arriving after the call ends would save the interview twice.
    const hasSavedRef = useRef(false);

    // Read inside the settle timeout, which would otherwise close over the
    // messages array as it was when the call ended.
    const messagesRef = useRef<SavedMessage[]>([]);

    // Why Vapi ended the call. Arrives just before the Daily ejection, and is
    // the only explanation available when the call dies before anything is said.
    const endedReasonRef = useRef("");

    useEffect(() => {
        const onCallStart = () => setCallStatus(CallStatus.ACTIVE);
        const onCallEnd = () => setCallEnded(true);

        const onMessage = (message: Message) => {
            if (message.type === "status-update") {
                if (message.status === "ended" && message.endedReason) {
                    endedReasonRef.current = message.endedReason;
                    console.info("Call ended by Vapi. Reason:", message.endedReason);
                }
                return;
            }

            if (message.type !== "transcript") return;

            if (message.transcriptType === "final") {
                const newMessage = { role: message.role, content: message.transcript };
                setMessages((prev) => [...prev, newMessage]);
                setPartialTranscript("");
            } else {
                setPartialTranscript(message.transcript);
            }
        };

        const onSpeechStart = () => setIsSpeaking(true);
        const onSpeechEnd = () => setIsSpeaking(false);

        // Local mic amplitude — doubles as a live "we can hear you" indicator.
        // If this never moves while speaking, the input device is the problem.
        const onLocalVolume = (volume: number) => setMicLevel(volume);

        const onError = (error: unknown) => {
            const text = describeError(error) || JSON.stringify(error ?? "");

            // Vapi tears down the Daily room when the call ends (hangup, max
            // duration, silence timeout). Daily reports that teardown as an
            // ejection error, which is not a failure — it is the call ending.
            // The real cause, if there was one, came in the status-update.
            if (/eject|meeting has ended|meeting ended/i.test(text)) {
                console.info(
                    "Call ended by server:",
                    text,
                    endedReasonRef.current ? `(reason: ${endedReasonRef.current})` : ""
                );
                setCallEnded(true);
                return;
            }

            console.error("VAPI Error:", text, error);
        };

        const onCallStartFailed = (event: unknown) => {
            const reason = describeError(event);
            console.error("VAPI failed to start the call:", reason, event);

            // start() resolves with null instead of throwing, so this handler is
            // the only place the reason reaches the candidate.
            toast.error(reason || "Could not start the call. Please try again.");
            setCallStatus(CallStatus.INACTIVE);
        };

        vapi.on("call-start", onCallStart);
        vapi.on("call-end", onCallEnd);
        vapi.on("message", onMessage);
        vapi.on("speech-start", onSpeechStart);
        vapi.on("speech-end", onSpeechEnd);
        vapi.on("local-volume-level", onLocalVolume);
        vapi.on("error", onError);
        vapi.on("call-start-failed", onCallStartFailed);

        return () => {
            vapi.off("call-start", onCallStart);
            vapi.off("call-end", onCallEnd);
            vapi.off("message", onMessage);
            vapi.off("speech-start", onSpeechStart);
            vapi.off("speech-end", onSpeechEnd);
            vapi.off("local-volume-level", onLocalVolume);
            vapi.off("error", onError);
            vapi.off("call-start-failed", onCallStartFailed);
        };
    }, []);

    useEffect(() => {
        messagesRef.current = messages;

        if (messages.length > 0) {
            setLastMessage(messages[messages.length - 1].content);
        }
    }, [messages]);

    useEffect(() => {
        if (!callEnded || hasSavedRef.current) return;

        const handleGenerateFeedback = async (
            transcript: SavedMessage[],
            targetInterviewId: string
        ) => {
            setStatusNote("Scoring your answers…");

            try {
                const result = await createFeedback({
                    interviewId: targetInterviewId,
                    userId: userId!,
                    transcript,
                    feedbackId,
                });

                if (result.success && result.feedbackId) {
                    router.push(`/interview/${targetInterviewId}/feedback`);
                } else {
                    toast.error("Could not generate feedback for this interview.");
                    router.push("/");
                }
            } catch (error) {
                console.error("Error creating feedback:", error);
                toast.error("Could not generate feedback for this interview.");
                router.push("/");
            }
        };

        // The "generate" flow has no interview document yet — the whole session
        // happened inside the call, so the record is built from the transcript
        // after the fact and then scored like any other interview.
        const generateInterview = async (transcript: SavedMessage[]) => {
            if (!userId) {
                toast.error("Please sign in again to generate an interview.");
                router.push("/sign-in");
                return;
            }

            if (transcript.length === 0) {
                // Nothing was said, so there is nothing to generate from. The
                // ended reason is the only clue as to why, and without it the
                // candidate is left retrying a call that will fail identically.
                const reason = endedReasonRef.current;
                const explanation = reason ? explainEndedReason(reason) : "";

                toast.error(
                    explanation
                        ? `${explanation} You can fill in the form below instead.`
                        : "The call ended before anything was said. Please try again, or use the form below.",
                    { duration: 10000 }
                );

                if (reason && !explanation) {
                    console.error("Call ended with reason:", reason);
                }

                setCallStatus(CallStatus.INACTIVE);
                setStatusNote("");
                hasSavedRef.current = false;
                setCallEnded(false);
                return;
            }

            setStatusNote("Saving your interview…");

            const result = await completeVoiceInterview({ userId, transcript });

            if (!result.success || !result.interviewId) {
                toast.error(result.error ?? "Failed to save the interview.");
                setStatusNote("");
                router.push("/");
                return;
            }

            // The call dropped before the interviewer asked anything, so there
            // are no answers to score — hand over the interview it had lined up
            // rather than sending the candidate back to the start.
            if (result.mode === "brief") {
                toast.info(
                    `The call ended before the questions started. Your interview is ready — ${result.questions?.length ?? 0} questions.`
                );
                router.push(`/interview/${result.interviewId}`);
                return;
            }

            await handleGenerateFeedback(transcript, result.interviewId);
        };

        const finishSession = async (transcript: SavedMessage[]) => {
            try {
                if (type === "generate") {
                    await generateInterview(transcript);
                    return;
                }

                if (!interviewId) {
                    router.push("/");
                    return;
                }

                setStatusNote("Saving your interview…");

                await saveInterview({
                    userId: userId!,
                    interviewId,
                    transcript,
                });

                await handleGenerateFeedback(transcript, interviewId);
            } catch (error) {
                console.error("Failed to finish the session:", error);
                toast.error("Something went wrong after the call ended.");
                router.push("/");
            }
        };

        // Restarted by each late-arriving message, so generation only runs once
        // the transcript has stopped growing.
        const timer = setTimeout(() => {
            if (hasSavedRef.current) return;
            hasSavedRef.current = true;
            setCallStatus(CallStatus.FINISHED);
            void finishSession(messagesRef.current);
        }, TRANSCRIPT_SETTLE_MS);

        return () => clearTimeout(timer);
    }, [callEnded, messages, type, userId, interviewId, feedbackId, router]);

    const handleCall = async () => {
        setCallStatus(CallStatus.CONNECTING);
        hasSavedRef.current = false;
        setCallEnded(false);
        setStatusNote("");
        endedReasonRef.current = "";

        const micProblem = await checkMicrophone();
        if (micProblem) {
            toast.error(micProblem, { duration: 10000 });
            setCallStatus(CallStatus.INACTIVE);
            return;
        }

        try {
            if (type === "generate") {
                // The interviewer is defined in code rather than referenced by
                // workflow id, so the call cannot fail on a workflow that is
                // missing from the Vapi dashboard.
                await vapi.start(liveInterviewer, {
                    variableValues: {
                        username: userName,
                        userid: userId,
                    },
                });
            } else {
                const formattedQuestions = questions?.map((q) => `- ${q}`).join("\n") || "";
                await vapi.start(interviewer, {
                    variableValues: {
                        questions: formattedQuestions,
                    },
                });
            }
        } catch (error) {
            // Without this the button stays disabled on "Connecting..." forever.
            console.error("Failed to start the interview:", error);
            toast.error("Could not start the call. Check your microphone and try again.");
            setCallStatus(CallStatus.INACTIVE);
        }
    };

    const handleSendTyped = () => {
        const content = typedInput.trim();
        if (!content || callStatus !== CallStatus.ACTIVE) return;

        // Push it into the model's context and ask it to reply, then mirror it
        // locally — only our `messages` state is persisted as the transcript.
        vapi.send({
            type: "add-message",
            message: { role: "user", content },
            triggerResponseEnabled: true,
        });
        setMessages((prev) => [...prev, { role: "user", content }]);
        setTypedInput("");
    };

    const toggleMute = () => {
        const next = !isMuted;
        vapi.setMuted(next);
        setIsMuted(next);
    };

    const isUserSpeaking = !isMuted && micLevel > 0.02;

    const handleDisconnect = async () => {
        try {
            await vapi.stop();
        } catch (error) {
            // Teardown errors from the underlying Daily transport must not block
            // the save/feedback flow — the transcript is already collected.
            console.error("Failed to stop VAPI call:", error);
        } finally {
            setCallEnded(true);
        }
    };

    // The live call takes over the screen on a phone; the generate view stays a
    // card inside the page, above the tab bar.
    const isCallMode = type === "interview";

    const statusPill =
        callStatus === CallStatus.ACTIVE
            ? {
                  label: "Live",
                  className: "border-green-400/40 bg-green-400/10 text-green-300",
                  dot: "bg-green-400 animate-pulse",
              }
            : callStatus === CallStatus.CONNECTING
                ? {
                      label: "Connecting",
                      className: "border-yellow-400/40 bg-yellow-400/10 text-yellow-300",
                      dot: "bg-yellow-400 animate-pulse",
                  }
                : callStatus === CallStatus.FINISHED
                    ? {
                          label: "Session complete",
                          className: "border-slate-500/40 bg-slate-500/10 text-slate-300",
                          dot: "bg-slate-400",
                      }
                    : {
                          label: "Ready to start",
                          className: "border-slate-600/50 bg-slate-800/60 text-slate-300",
                          dot: "bg-slate-500",
                      };

    const aiStatusText =
        callStatus === CallStatus.ACTIVE
            ? isSpeaking
                ? "Speaking…"
                : "Listening…"
            : callStatus === CallStatus.CONNECTING
                ? "Connecting…"
                : callStatus === CallStatus.FINISHED
                    ? "Done"
                    : "Ready";

    return (
        <div
            className={cn(
                "relative isolate border border-slate-700/40 bg-gradient-to-br from-slate-900 via-purple-900 to-slate-900 shadow-2xl rounded-2xl sm:rounded-3xl",
                // Break out of the page gutter so the call fills a phone screen.
                isCallMode && "-mx-4 sm:mx-0"
            )}
        >
            {/* Ambient glow — clipped to the card and never interactive. */}
            <div className="pointer-events-none absolute inset-0 -z-10 overflow-hidden rounded-[inherit]">
                <div className="absolute -right-20 -top-20 size-56 rounded-full bg-purple-500 opacity-20 blur-3xl sm:size-80" />
                <div className="absolute -bottom-20 -left-20 size-56 rounded-full bg-cyan-500 opacity-20 blur-3xl sm:size-80" />
                <div className="absolute left-1/2 top-1/2 size-64 -translate-x-1/2 -translate-y-1/2 rounded-full bg-indigo-500 opacity-10 blur-3xl sm:size-96" />
            </div>

            <div className="relative flex flex-col gap-4 px-4 pt-5 sm:gap-6 sm:px-6 sm:pt-7">
                {/* Header */}
                <div className="flex flex-col items-center gap-2 text-center">
                    <h2 className="bg-gradient-to-r from-cyan-400 to-purple-400 bg-clip-text font-bold text-transparent">
                        {isCallMode ? "AI Interview Session" : "Talk it through"}
                    </h2>
                    <span
                        className={cn(
                            "inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[11px] font-semibold uppercase tracking-wider",
                            statusPill.className
                        )}
                    >
                        <span className={cn("size-1.5 rounded-full", statusPill.dot)} />
                        {statusPill.label}
                    </span>
                </div>

                {/* Participants — side by side on a phone, roomier from sm up. */}
                <div className="grid grid-cols-2 gap-3 sm:flex sm:items-stretch sm:justify-center sm:gap-6">
                    {/* AI interviewer */}
                    <div className="rounded-2xl border border-slate-700/50 bg-slate-800/80 p-4 backdrop-blur-sm sm:max-w-xs sm:flex-1 sm:p-6">
                        <div className="flex flex-col items-center text-center">
                            <div className="relative mb-3">
                                <div
                                    className={cn(
                                        "size-16 overflow-hidden rounded-full border-4 transition-all duration-300 sm:size-24",
                                        isSpeaking
                                            ? "border-cyan-400 shadow-[0_0_24px_rgba(6,182,212,0.5)]"
                                            : "border-slate-600"
                                    )}
                                >
                                    <Image
                                        src="/ai-avatar.png"
                                        alt="AI interviewer"
                                        width={96}
                                        height={96}
                                        className="size-full object-cover"
                                    />
                                </div>

                                {isSpeaking && (
                                    <span className="absolute -inset-1.5 animate-ping rounded-full border-2 border-cyan-400" />
                                )}

                                <span
                                    className={cn(
                                        "absolute -bottom-0.5 -right-0.5 size-5 rounded-full border-2 border-slate-800",
                                        callStatus === CallStatus.ACTIVE
                                            ? "bg-green-500"
                                            : callStatus === CallStatus.CONNECTING
                                                ? "bg-yellow-500 animate-pulse"
                                                : "bg-slate-500"
                                    )}
                                />
                            </div>

                            <p className="text-sm font-bold text-white sm:text-base">
                                AI Interviewer
                            </p>
                            <p className="mt-0.5 text-[11px] text-slate-400 sm:text-xs">
                                {aiStatusText}
                            </p>
                        </div>
                    </div>

                    {/* Connection visualisation — decoration, desktop only. */}
                    <div className="hidden lg:flex lg:flex-col lg:items-center lg:justify-center">
                        <div className="flex items-center space-x-2">
                            {[...Array(5)].map((_, i) => (
                                <div
                                    key={i}
                                    className={cn(
                                        "size-2 rounded-full transition-all duration-300",
                                        callStatus === CallStatus.ACTIVE
                                            ? "bg-cyan-400 animate-pulse"
                                            : callStatus === CallStatus.CONNECTING
                                                ? "bg-yellow-400 animate-bounce"
                                                : "bg-slate-600"
                                    )}
                                    style={{ animationDelay: `${i * 100}ms` }}
                                />
                            ))}
                        </div>
                        <div className="mt-2 text-xs uppercase tracking-wider text-slate-400">
                            {callStatus === CallStatus.ACTIVE
                                ? "Live Connection"
                                : callStatus === CallStatus.CONNECTING
                                    ? "Establishing…"
                                    : "Disconnected"}
                        </div>
                    </div>

                    {/* Candidate */}
                    <div className="rounded-2xl border border-slate-700/50 bg-slate-800/80 p-4 backdrop-blur-sm sm:max-w-xs sm:flex-1 sm:p-6">
                        <div className="flex flex-col items-center text-center">
                            <div className="relative mb-3">
                                <div
                                    className={cn(
                                        "size-16 overflow-hidden rounded-full border-4 transition-all duration-200 sm:size-24",
                                        isUserSpeaking
                                            ? "border-green-400 shadow-[0_0_24px_rgba(74,222,128,0.5)]"
                                            : "border-purple-500 shadow-[0_0_16px_rgba(168,85,247,0.3)]"
                                    )}
                                >
                                    <Image
                                        src="/user-avatar.png"
                                        alt=""
                                        width={96}
                                        height={96}
                                        className="size-full object-cover"
                                    />
                                </div>

                                <span
                                    className={cn(
                                        "absolute -bottom-0.5 -right-0.5 flex size-5 items-center justify-center rounded-full border-2 border-slate-800",
                                        isMuted ? "bg-red-500" : "bg-blue-500"
                                    )}
                                >
                                    {isMuted ? (
                                        <MicOff className="size-2.5 text-white" />
                                    ) : (
                                        <Mic className="size-2.5 text-white" />
                                    )}
                                </span>
                            </div>

                            <p className="max-w-full truncate text-sm font-bold text-white sm:text-base">
                                {userName}
                            </p>

                            {/* Live mic meter — if these bars never move while you
                                talk, the browser is not capturing audio. */}
                            <div className="mt-2 flex h-5 items-end justify-center gap-1">
                                {[...Array(7)].map((_, i) => {
                                    const active =
                                        callStatus === CallStatus.ACTIVE && micLevel * 7 > i;

                                    return (
                                        <div
                                            key={i}
                                            className={cn(
                                                "w-1 rounded-full transition-all duration-100 sm:w-1.5",
                                                active ? "bg-green-400" : "bg-slate-600"
                                            )}
                                            style={{ height: active ? `${7 + i * 2}px` : "5px" }}
                                        />
                                    );
                                })}
                            </div>

                            <p className="mt-1.5 text-[10px] uppercase tracking-wider text-slate-500 sm:text-[11px]">
                                {callStatus !== CallStatus.ACTIVE
                                    ? "Mic idle"
                                    : isMuted
                                        ? "Muted"
                                        : isUserSpeaking
                                            ? "Hearing you"
                                            : "Waiting"}
                            </p>
                        </div>
                    </div>
                </div>

                {/* Transcript */}
                {(messages.length > 0 || partialTranscript) && (
                    <div className="rounded-2xl border border-slate-700/50 bg-slate-800/90 p-4 backdrop-blur-sm sm:p-5">
                        <div className="mb-3 flex items-center justify-between gap-3">
                            <h4 className="flex items-center text-sm font-semibold text-white sm:text-base">
                                <span className="mr-2 size-2.5 animate-pulse rounded-full bg-green-500" />
                                Live Transcript
                            </h4>
                            <span className="text-[11px] uppercase tracking-wider text-slate-400">
                                {messages.length} messages
                            </span>
                        </div>

                        <div className="max-h-28 overflow-y-auto overscroll-contain no-scrollbar sm:max-h-40">
                            <p className="animate-fadeIn text-sm leading-relaxed text-slate-300 sm:text-base">
                                {lastMessage}
                            </p>
                            {partialTranscript && (
                                <p className="mt-1 text-sm italic leading-relaxed text-slate-400">
                                    {partialTranscript}
                                </p>
                            )}
                        </div>
                    </div>
                )}

                {/* Typed answer — fallback when the mic is unavailable, and for
                    anything easier to type than to say (code, names, numbers). */}
                {callStatus === CallStatus.ACTIVE && (
                    <div className="rounded-2xl border border-slate-700/50 bg-slate-800/90 p-3 backdrop-blur-sm sm:p-4">
                        <div className="flex items-end gap-2">
                            <textarea
                                value={typedInput}
                                onChange={(e) => setTypedInput(e.target.value)}
                                onKeyDown={(e) => {
                                    if (e.key === "Enter" && !e.shiftKey) {
                                        e.preventDefault();
                                        handleSendTyped();
                                    }
                                }}
                                rows={1}
                                placeholder="Type your answer instead…"
                                className="min-h-12 flex-1 resize-none rounded-xl border border-slate-700/60 bg-slate-900/70 px-4 py-3 text-base text-slate-200 transition placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none focus:ring-1 focus:ring-cyan-400"
                            />

                            <button
                                type="button"
                                onClick={handleSendTyped}
                                disabled={!typedInput.trim()}
                                aria-label="Send typed answer"
                                className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-gradient-to-r from-cyan-500 to-purple-600 text-white shadow-lg transition-all duration-200 active:scale-95 disabled:opacity-40"
                            >
                                <SendHorizonal className="size-5" />
                            </button>
                        </div>
                    </div>
                )}

                {/* Post-call work: generating questions or scoring answers */}
                {statusNote && (
                    <div className="flex items-center justify-center gap-3 text-slate-300">
                        <span className="size-5 animate-spin rounded-full border-2 border-cyan-400 border-t-transparent" />
                        <span className="text-sm tracking-wide">{statusNote}</span>
                    </div>
                )}
            </div>

            {/* Controls. During a live call they stick to the bottom of the
                viewport, which on a phone is the only place a thumb reaches
                without moving; the tab bar hides itself on that route. */}
            <div
                className={cn(
                    "z-30 flex items-center gap-3 px-4 pb-5 pt-4 sm:px-6 sm:pb-7",
                    isCallMode &&
                        "sticky bottom-0 rounded-b-2xl border-t border-white/10 bg-slate-900/90 backdrop-blur-md pb-[calc(env(safe-area-inset-bottom)_+_1.25rem)] sm:rounded-b-3xl"
                )}
            >
                {callStatus !== CallStatus.ACTIVE ? (
                    <button
                        className="group relative min-h-14 w-full rounded-2xl bg-gradient-to-r from-cyan-500 to-purple-600 px-8 text-base font-bold text-white shadow-2xl transition-all duration-300 active:scale-[0.98] disabled:opacity-50 disabled:active:scale-100 sm:mx-auto sm:w-auto sm:min-w-64"
                        onClick={handleCall}
                        disabled={callStatus === CallStatus.CONNECTING || !!statusNote}
                    >
                        <span className="flex items-center justify-center gap-2">
                            {callStatus === CallStatus.CONNECTING && (
                                <span className="size-5 animate-spin rounded-full border-2 border-white border-t-transparent" />
                            )}
                            {callStatus === CallStatus.CONNECTING
                                ? "Connecting…"
                                : isCallMode
                                    ? "Start Interview"
                                    : "Start talking"}
                        </span>
                    </button>
                ) : (
                    <>
                        <button
                            type="button"
                            onClick={toggleMute}
                            aria-pressed={isMuted}
                            aria-label={isMuted ? "Unmute microphone" : "Mute microphone"}
                            className={cn(
                                "flex size-14 shrink-0 items-center justify-center rounded-2xl border transition-all duration-200 active:scale-95",
                                isMuted
                                    ? "border-red-500/60 bg-red-500/20 text-red-300"
                                    : "border-slate-700/60 bg-slate-800/80 text-slate-200"
                            )}
                        >
                            {isMuted ? (
                                <MicOff className="size-5" />
                            ) : (
                                <Mic className="size-5" />
                            )}
                        </button>

                        <button
                            className="min-h-14 flex-1 rounded-2xl bg-gradient-to-r from-red-500 to-red-600 px-6 text-base font-bold text-white shadow-2xl transition-all duration-300 active:scale-[0.98] sm:flex-none sm:min-w-64"
                            onClick={handleDisconnect}
                        >
                            <span className="flex items-center justify-center gap-2">
                                <PhoneOff className="size-5" />
                                End Interview
                            </span>
                        </button>
                    </>
                )}
            </div>
        </div>
    );
};

export default Agent;