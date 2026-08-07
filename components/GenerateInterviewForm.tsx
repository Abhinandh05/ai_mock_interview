"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { generateInterviewFromForm } from "@/lib/action/generate.action";

/**
 * Generate an interview by typing the brief instead of speaking it.
 *
 * The voice flow depends on Vapi holding the call open long enough to collect
 * the brief; when it drops early ("Meeting ended due to ejection") there is no
 * transcript to generate from. This path talks to Groq directly, so it works
 * regardless of what the call did.
 */
const GenerateInterviewForm = ({ userId }: { userId?: string }) => {
    const router = useRouter();

    const [role, setRole] = useState("");
    const [level, setLevel] = useState("Mid");
    const [type, setType] = useState("Mixed");
    const [techstack, setTechstack] = useState("");
    const [amount, setAmount] = useState(5);
    const [isGenerating, setIsGenerating] = useState(false);

    const handleSubmit = async (event: React.FormEvent) => {
        event.preventDefault();

        if (!userId) {
            toast.error("Please sign in again.");
            router.push("/sign-in");
            return;
        }

        if (!role.trim()) {
            toast.error("Enter the role you want to practise for.");
            return;
        }

        setIsGenerating(true);

        try {
            const result = await generateInterviewFromForm({
                userId,
                role,
                level,
                type,
                techstack,
                amount,
            });

            if (result.success && result.interviewId) {
                toast.success(
                    `Your interview is ready — ${result.questions?.length ?? 0} questions.`
                );
                router.push(`/interview/${result.interviewId}`);
            } else {
                toast.error(result.error ?? "Failed to generate the interview.");
            }
        } catch (error) {
            console.error("Failed to generate the interview:", error);
            toast.error("Failed to generate the interview.");
        } finally {
            setIsGenerating(false);
        }
    };

    const fieldClass =
        "w-full bg-slate-900/70 text-slate-200 placeholder:text-slate-500 rounded-lg px-4 py-2.5 border border-slate-700/60 focus:border-cyan-400 focus:outline-none focus:ring-1 focus:ring-cyan-400 transition";
    const labelClass = "block text-xs uppercase tracking-wider text-slate-400 mb-1.5";

    return (
        <div className="relative mt-6">
            <div className="absolute -inset-0.5 bg-gradient-to-r from-cyan-400 to-purple-600 rounded-2xl blur opacity-25" />
            <form
                onSubmit={handleSubmit}
                className="relative bg-slate-800/95 backdrop-blur-sm rounded-2xl p-6 border border-slate-700/50 shadow-2xl"
            >
                <h3 className="text-lg font-semibold text-white mb-1">
                    Prefer to type it?
                </h3>
                <p className="text-sm text-slate-400 mb-5">
                    Fill this in and the questions are generated straight away — no call needed.
                </p>

                <div className="grid gap-4 sm:grid-cols-2">
                    <div className="sm:col-span-2">
                        <label className={labelClass} htmlFor="role">
                            Role
                        </label>
                        <input
                            id="role"
                            value={role}
                            onChange={(e) => setRole(e.target.value)}
                            placeholder="Frontend Developer"
                            className={fieldClass}
                        />
                    </div>

                    <div>
                        <label className={labelClass} htmlFor="level">
                            Experience level
                        </label>
                        <select
                            id="level"
                            value={level}
                            onChange={(e) => setLevel(e.target.value)}
                            className={fieldClass}
                        >
                            <option value="Junior">Junior</option>
                            <option value="Mid">Mid</option>
                            <option value="Senior">Senior</option>
                        </select>
                    </div>

                    <div>
                        <label className={labelClass} htmlFor="type">
                            Focus
                        </label>
                        <select
                            id="type"
                            value={type}
                            onChange={(e) => setType(e.target.value)}
                            className={fieldClass}
                        >
                            <option value="Technical">Technical</option>
                            <option value="Behavioural">Behavioural</option>
                            <option value="Mixed">Mixed</option>
                        </select>
                    </div>

                    <div>
                        <label className={labelClass} htmlFor="techstack">
                            Tech stack
                        </label>
                        <input
                            id="techstack"
                            value={techstack}
                            onChange={(e) => setTechstack(e.target.value)}
                            placeholder="React, TypeScript, Node"
                            className={fieldClass}
                        />
                    </div>

                    <div>
                        <label className={labelClass} htmlFor="amount">
                            Number of questions
                        </label>
                        <input
                            id="amount"
                            type="number"
                            min={1}
                            max={20}
                            value={amount}
                            onChange={(e) => setAmount(Number(e.target.value))}
                            className={fieldClass}
                        />
                    </div>
                </div>

                <button
                    type="submit"
                    disabled={isGenerating}
                    className="mt-6 w-full sm:w-auto px-8 py-3 bg-gradient-to-r from-cyan-500 to-purple-600 text-white font-semibold rounded-lg shadow-lg hover:shadow-cyan-500/25 transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                    <span className="flex items-center justify-center">
                        {isGenerating && (
                            <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin mr-2" />
                        )}
                        {isGenerating ? "Generating…" : "Generate interview"}
                    </span>
                </button>
            </form>
        </div>
    );
};

export default GenerateInterviewForm;
