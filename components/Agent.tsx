"use client";

import Image from "next/image";
import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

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

    return (
        <div className="min-h-screen bg-gradient-to-br from-slate-900 via-purple-900 to-slate-900 relative overflow-hidden">
            {/* Animated background elements */}
            <div className="absolute inset-0 overflow-hidden">
                <div className="absolute -top-40 -right-40 w-80 h-80 bg-purple-500 rounded-full mix-blend-multiply filter blur-xl opacity-20 animate-pulse"></div>
                <div className="absolute -bottom-40 -left-40 w-80 h-80 bg-cyan-500 rounded-full mix-blend-multiply filter blur-xl opacity-20 animate-pulse animation-delay-2000"></div>
                <div className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 w-96 h-96 bg-indigo-500 rounded-full mix-blend-multiply filter blur-xl opacity-10 animate-pulse animation-delay-4000"></div>
            </div>

            {/* Neural network pattern overlay */}
            <div className="absolute inset-0 opacity-10">
                <div className="absolute top-1/4 left-1/4 w-2 h-2 bg-cyan-400 rounded-full animate-ping"></div>
                <div className="absolute top-1/2 left-1/3 w-1 h-1 bg-purple-400 rounded-full animate-ping animation-delay-1000"></div>
                <div className="absolute top-1/3 right-1/4 w-1.5 h-1.5 bg-indigo-400 rounded-full animate-ping animation-delay-2000"></div>
                <div className="absolute bottom-1/3 left-1/2 w-1 h-1 bg-pink-400 rounded-full animate-ping animation-delay-3000"></div>
            </div>

            <div className="relative z-10 container mx-auto px-4 py-8 h-screen flex flex-col">
                {/* Header */}
                <div className="text-center mb-8">
                    <h1 className="text-4xl font-bold text-white mb-2 bg-gradient-to-r from-cyan-400 to-purple-400 bg-clip-text text-transparent">
                        AI Interview Session
                    </h1>
                    <div className="w-32 h-1 bg-gradient-to-r from-cyan-400 to-purple-400 mx-auto rounded-full"></div>
                </div>

                {/* Main interview view */}
                <div className="flex-1 flex flex-col lg:flex-row gap-8 items-center justify-center">
                    {/* AI Interviewer Card */}
                    <div className="relative group">
                        <div className="absolute -inset-0.5 bg-gradient-to-r from-cyan-400 to-purple-600 rounded-2xl blur opacity-75 group-hover:opacity-100 transition duration-1000 group-hover:duration-200 animate-tilt"></div>
                        <div className="relative bg-slate-800/90 backdrop-blur-sm rounded-2xl p-8 border border-slate-700/50 shadow-2xl">
                            <div className="text-center">
                                <div className="relative inline-block mb-4">
                                    <div className={cn(
                                        "w-24 h-24 rounded-full overflow-hidden border-4 transition-all duration-300",
                                        isSpeaking
                                            ? "border-cyan-400 shadow-[0_0_30px_rgba(6,182,212,0.5)] animate-pulse"
                                            : "border-slate-600"
                                    )}>
                                        <Image
                                            src="/ai-avatar.png"
                                            alt="AI"
                                            width={96}
                                            height={96}
                                            className="object-cover w-full h-full"
                                        />
                                    </div>

                                    {/* Speaking indicator */}
                                    {isSpeaking && (
                                        <div className="absolute -inset-2 border-2 border-cyan-400 rounded-full animate-ping"></div>
                                    )}

                                    {/* Status indicator */}
                                    <div className={cn(
                                        "absolute -bottom-1 -right-1 w-6 h-6 rounded-full border-2 border-slate-800 flex items-center justify-center",
                                        callStatus === "ACTIVE"
                                            ? "bg-green-500 animate-pulse"
                                            : callStatus === "CONNECTING"
                                                ? "bg-yellow-500 animate-spin"
                                                : "bg-slate-500"
                                    )}>
                                        <div className="w-2 h-2 rounded-full bg-white"></div>
                                    </div>
                                </div>

                                <h3 className="text-xl font-bold text-white mb-2">AI Interviewer</h3>
                                <p className="text-sm text-slate-400">
                                    {callStatus === "ACTIVE" ? (isSpeaking ? "Speaking..." : "Listening...") :
                                        callStatus === "CONNECTING" ? "Connecting..." :
                                            callStatus === "FINISHED" ? "Session Complete" :
                                                "Ready to Start"}
                                </p>
                            </div>
                        </div>
                    </div>

                    {/* Connection visualization */}
                    <div className="hidden lg:flex flex-col items-center justify-center">
                        <div className="flex items-center space-x-2">
                            {[...Array(5)].map((_, i) => (
                                <div
                                    key={i}
                                    className={cn(
                                        "w-2 h-2 rounded-full transition-all duration-300",
                                        callStatus === "ACTIVE"
                                            ? "bg-cyan-400 animate-pulse"
                                            : callStatus === "CONNECTING"
                                                ? "bg-yellow-400 animate-bounce"
                                                : "bg-slate-600",
                                        `animation-delay-${i * 100}`
                                    )}
                                />
                            ))}
                        </div>
                        <div className="text-xs text-slate-400 mt-2 uppercase tracking-wider">
                            {callStatus === "ACTIVE" ? "Live Connection" :
                                callStatus === "CONNECTING" ? "Establishing..." :
                                    "Disconnected"}
                        </div>
                    </div>

                    {/* User Card */}
                    <div className="relative group">
                        <div className="absolute -inset-0.5 bg-gradient-to-r from-purple-600 to-pink-600 rounded-2xl blur opacity-75 group-hover:opacity-100 transition duration-1000 group-hover:duration-200 animate-tilt"></div>
                        <div className="relative bg-slate-800/90 backdrop-blur-sm rounded-2xl p-8 border border-slate-700/50 shadow-2xl">
                            <div className="text-center">
                                <div className="relative inline-block mb-4">
                                    <div className={cn(
                                        "w-24 h-24 rounded-full overflow-hidden border-4 transition-all duration-200",
                                        isUserSpeaking
                                            ? "border-green-400 shadow-[0_0_30px_rgba(74,222,128,0.5)]"
                                            : "border-purple-500 shadow-[0_0_20px_rgba(168,85,247,0.3)]"
                                    )}>
                                        <Image
                                            src="/user-avatar.png"
                                            alt="User"
                                            width={96}
                                            height={96}
                                            className="object-cover w-full h-full"
                                        />
                                    </div>

                                    {/* User status indicator */}
                                    <div className={cn(
                                        "absolute -bottom-1 -right-1 w-6 h-6 rounded-full border-2 border-slate-800 flex items-center justify-center",
                                        isMuted ? "bg-red-500" : "bg-blue-500"
                                    )}>
                                        <div className="w-2 h-2 rounded-full bg-white"></div>
                                    </div>
                                </div>

                                <h3 className="text-xl font-bold text-white mb-2">{userName}</h3>
                                <p className="text-sm text-slate-400 mb-3">Candidate</p>

                                {/* Live mic meter — if these bars never move while
                                    you talk, the browser is not capturing audio. */}
                                <div className="flex items-end justify-center gap-1 h-6">
                                    {[...Array(7)].map((_, i) => {
                                        const active = callStatus === "ACTIVE" && micLevel * 7 > i;
                                        return (
                                            <div
                                                key={i}
                                                className={cn(
                                                    "w-1.5 rounded-full transition-all duration-100",
                                                    active ? "bg-green-400" : "bg-slate-600"
                                                )}
                                                style={{ height: active ? `${8 + i * 2.5}px` : "6px" }}
                                            />
                                        );
                                    })}
                                </div>
                                <p className="text-[11px] text-slate-500 mt-2 uppercase tracking-wider">
                                    {callStatus !== "ACTIVE"
                                        ? "Mic idle"
                                        : isMuted
                                            ? "Muted"
                                            : isUserSpeaking
                                                ? "Hearing you"
                                                : "Waiting for speech"}
                                </p>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Transcript Display */}
                {(messages.length > 0 || partialTranscript) && (
                    <div className="mt-8 relative">
                        <div className="absolute -inset-0.5 bg-gradient-to-r from-cyan-400 to-purple-600 rounded-xl blur opacity-30"></div>
                        <div className="relative bg-slate-800/95 backdrop-blur-sm rounded-xl p-6 border border-slate-700/50 shadow-2xl">
                            <div className="flex items-center justify-between mb-4">
                                <h4 className="text-lg font-semibold text-white flex items-center">
                                    <div className="w-3 h-3 bg-green-500 rounded-full mr-2 animate-pulse"></div>
                                    Live Transcript
                                </h4>
                                <div className="text-xs text-slate-400 uppercase tracking-wider">
                                    {messages.length} Messages
                                </div>
                            </div>

                            <div className="max-h-32 overflow-y-auto">
                                <p className="text-slate-300 leading-relaxed animate-fadeIn">
                                    {lastMessage}
                                </p>
                                {partialTranscript && (
                                    <p className="text-slate-400 italic leading-relaxed mt-1">
                                        {partialTranscript}
                                    </p>
                                )}
                            </div>
                        </div>
                    </div>
                )}

                {/* Typed answer — fallback when the mic is unavailable, and for
                    anything easier to type than to say (code, names, numbers). */}
                {callStatus === "ACTIVE" && (
                    <div className="mt-4 relative">
                        <div className="absolute -inset-0.5 bg-gradient-to-r from-purple-600 to-pink-600 rounded-xl blur opacity-25"></div>
                        <div className="relative bg-slate-800/95 backdrop-blur-sm rounded-xl p-4 border border-slate-700/50 shadow-2xl">
                            <div className="flex items-end gap-3">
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
                                    placeholder="Type your answer instead… (Enter to send, Shift+Enter for a new line)"
                                    className="flex-1 resize-none bg-slate-900/70 text-slate-200 placeholder:text-slate-500 rounded-lg px-4 py-3 border border-slate-700/60 focus:border-cyan-400 focus:outline-none focus:ring-1 focus:ring-cyan-400 transition"
                                />

                                <button
                                    type="button"
                                    onClick={toggleMute}
                                    title={isMuted ? "Unmute microphone" : "Mute microphone"}
                                    className={cn(
                                        "px-4 py-3 rounded-lg font-medium border transition-all duration-200",
                                        isMuted
                                            ? "bg-red-500/20 border-red-500/60 text-red-300 hover:bg-red-500/30"
                                            : "bg-slate-900/70 border-slate-700/60 text-slate-300 hover:bg-slate-700/50"
                                    )}
                                >
                                    {isMuted ? "Unmute" : "Mute"}
                                </button>

                                <button
                                    type="button"
                                    onClick={handleSendTyped}
                                    disabled={!typedInput.trim()}
                                    className="px-6 py-3 bg-gradient-to-r from-cyan-500 to-purple-600 text-white font-semibold rounded-lg shadow-lg hover:shadow-cyan-500/25 transition-all duration-200 disabled:opacity-40 disabled:cursor-not-allowed"
                                >
                                    Send
                                </button>
                            </div>
                        </div>
                    </div>
                )}

                {/* Post-call work: generating questions or scoring answers */}
                {statusNote && (
                    <div className="mt-6 flex items-center justify-center gap-3 text-slate-300">
                        <div className="w-5 h-5 border-2 border-cyan-400 border-t-transparent rounded-full animate-spin" />
                        <span className="text-sm tracking-wide">{statusNote}</span>
                    </div>
                )}

                {/* Control Buttons */}
                <div className="flex justify-center mt-8">
                    {callStatus !== "ACTIVE" ? (
                        <button
                            className="group relative px-8 py-4 bg-gradient-to-r from-cyan-500 to-purple-600 text-white font-bold text-lg rounded-xl shadow-2xl hover:shadow-cyan-500/25 transition-all duration-300 transform hover:scale-105 active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
                            onClick={handleCall}
                            disabled={callStatus === CallStatus.CONNECTING || !!statusNote}
                        >
                            {/* Button background effect */}
                            <div className="absolute inset-0 bg-gradient-to-r from-cyan-600 to-purple-700 rounded-xl blur opacity-0 group-hover:opacity-100 transition duration-300 -z-10"></div>

                            {/* Connecting animation */}
                            {callStatus === "CONNECTING" && (
                                <div className="absolute inset-0 bg-gradient-to-r from-cyan-400 to-purple-500 rounded-xl animate-pulse"></div>
                            )}

                            <span className="relative flex items-center justify-center">
                                {callStatus === "CONNECTING" && (
                                    <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin mr-2"></div>
                                )}
                                {callStatus === "INACTIVE" || callStatus === "FINISHED" ? "Start Interview" : "Connecting..."}
                            </span>
                        </button>
                    ) : (
                        <button
                            className="group relative px-8 py-4 bg-gradient-to-r from-red-500 to-red-600 text-white font-bold text-lg rounded-xl shadow-2xl hover:shadow-red-500/25 transition-all duration-300 transform hover:scale-105 active:scale-95"
                            onClick={handleDisconnect}
                        >
                            <div className="absolute inset-0 bg-gradient-to-r from-red-600 to-red-700 rounded-xl blur opacity-0 group-hover:opacity-100 transition duration-300 -z-10"></div>

                            <span className="relative flex items-center justify-center">
                                <div className="w-2 h-2 bg-white rounded-full mr-2 animate-pulse"></div>
                                End Interview
                            </span>
                        </button>
                    )}
                </div>
            </div>

            <style jsx>{`
                @keyframes tilt {
                    0%, 50%, 100% { transform: rotate(0deg); }
                    25% { transform: rotate(1deg); }
                    75% { transform: rotate(-1deg); }
                }
                
                @keyframes fadeIn {
                    from { opacity: 0; transform: translateY(10px); }
                    to { opacity: 1; transform: translateY(0); }
                }
                
                .animate-tilt {
                    animation: tilt 10s infinite linear;
                }
                
                .animate-fadeIn {
                    animation: fadeIn 0.5s ease-out;
                }
                
                .animation-delay-100 { animation-delay: 100ms; }
                .animation-delay-200 { animation-delay: 200ms; }
                .animation-delay-300 { animation-delay: 300ms; }
                .animation-delay-400 { animation-delay: 400ms; }
                .animation-delay-1000 { animation-delay: 1000ms; }
                .animation-delay-2000 { animation-delay: 2000ms; }
                .animation-delay-3000 { animation-delay: 3000ms; }
                .animation-delay-4000 { animation-delay: 4000ms; }
            `}</style>
        </div>
    );
};

export default Agent;