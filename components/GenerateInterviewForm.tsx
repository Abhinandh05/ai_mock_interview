"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import {
    DOMAINS,
    getDomain,
    type InterviewCategory,
} from "@/constants/domains";
import { generateInterviewFromForm } from "@/lib/action/generate.action";

const CUSTOM_ROLE = "__custom__";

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

    const [category, setCategory] = useState<InterviewCategory>("tech");
    const [roleChoice, setRoleChoice] = useState(getDomain("tech").defaultRole);
    const [customRole, setCustomRole] = useState("");
    const [level, setLevel] = useState(getDomain("tech").defaultLevel);
    const [type, setType] = useState(getDomain("tech").defaultType);
    const [techstack, setTechstack] = useState("");
    const [amount, setAmount] = useState(5);
    const [isGenerating, setIsGenerating] = useState(false);

    const domain = useMemo(() => getDomain(category), [category]);
    const role = roleChoice === CUSTOM_ROLE ? customRole : roleChoice;

    /** A tech level or a marketing stack makes no sense once the domain flips. */
    const handleCategoryChange = (next: InterviewCategory) => {
        if (next === category) return;

        const nextDomain = getDomain(next);
        setCategory(next);
        setRoleChoice(nextDomain.defaultRole);
        setCustomRole("");
        setLevel(nextDomain.defaultLevel);
        setType(nextDomain.defaultType);
        setTechstack("");
    };

    const selectedSkills = techstack
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean);

    const toggleSkill = (skill: string) => {
        const exists = selectedSkills.some(
            (item) => item.toLowerCase() === skill.toLowerCase()
        );

        const next = exists
            ? selectedSkills.filter((item) => item.toLowerCase() !== skill.toLowerCase())
            : [...selectedSkills, skill];

        setTechstack(next.join(", "));
    };

    const handleSubmit = async (event: React.FormEvent) => {
        event.preventDefault();

        if (!userId) {
            toast.error("Please sign in again.");
            router.push("/sign-in");
            return;
        }

        if (!role.trim()) {
            toast.error("Pick a role, or choose Other and type one in.");
            return;
        }

        setIsGenerating(true);

        try {
            const result = await generateInterviewFromForm({
                userId,
                category,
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

    // 16px text keeps iOS from zooming the viewport when a field takes focus,
    // and min-h-12 keeps every control inside a comfortable thumb target.
    const fieldClass =
        "w-full bg-slate-900/70 text-slate-200 placeholder:text-slate-500 rounded-xl px-4 min-h-12 py-3 text-base border border-slate-700/60 focus:border-cyan-400 focus:outline-none focus:ring-1 focus:ring-cyan-400 transition";
    const labelClass = "block text-xs uppercase tracking-wider text-slate-400 mb-1.5";

    return (
        <div className="relative">
            <div className="absolute -inset-0.5 bg-gradient-to-r from-cyan-400 to-purple-600 rounded-2xl blur opacity-25" />
            <form
                onSubmit={handleSubmit}
                className="relative bg-slate-800/95 backdrop-blur-sm rounded-2xl p-4 border border-slate-700/50 shadow-2xl sm:p-6"
            >
                <h3 className="text-base font-semibold text-white mb-1 sm:text-lg">
                    Prefer to type it?
                </h3>
                <p className="text-sm text-slate-400 mb-5 leading-relaxed">
                    Pick your track and role, and the questions are generated straight
                    away — no call needed.
                </p>

                <div className="mb-5">
                    <span className={labelClass}>Interview track</span>
                    <div className="grid gap-3 sm:grid-cols-2">
                        {DOMAINS.map((option) => {
                            const isActive = option.id === category;

                            return (
                                <button
                                    key={option.id}
                                    type="button"
                                    onClick={() => handleCategoryChange(option.id)}
                                    aria-pressed={isActive}
                                    className={`text-left rounded-xl px-4 py-3 min-h-14 border transition ${
                                        isActive
                                            ? "border-cyan-400 bg-cyan-400/10 shadow-lg shadow-cyan-500/10"
                                            : "border-slate-700/60 bg-slate-900/60 hover:border-slate-500"
                                    }`}
                                >
                                    <span
                                        className={`block font-semibold ${
                                            isActive ? "text-cyan-300" : "text-slate-200"
                                        }`}
                                    >
                                        {option.label}
                                    </span>
                                    <span className="block text-xs text-slate-400 mt-1">
                                        {option.blurb}
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                    <div className="sm:col-span-2">
                        <label className={labelClass} htmlFor="role">
                            Role
                        </label>
                        <select
                            id="role"
                            value={roleChoice}
                            onChange={(e) => setRoleChoice(e.target.value)}
                            className={fieldClass}
                        >
                            {domain.roleGroups.map((group) => (
                                <optgroup key={group.group} label={group.group}>
                                    {group.roles.map((option) => (
                                        <option key={option} value={option}>
                                            {option}
                                        </option>
                                    ))}
                                </optgroup>
                            ))}
                            <option value={CUSTOM_ROLE}>Other (type my own)</option>
                        </select>

                        {roleChoice === CUSTOM_ROLE && (
                            <input
                                id="custom-role"
                                value={customRole}
                                onChange={(e) => setCustomRole(e.target.value)}
                                placeholder={
                                    category === "mba"
                                        ? "Sustainability Strategy Manager"
                                        : "Platform Engineer"
                                }
                                className={`${fieldClass} mt-2`}
                            />
                        )}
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
                            {domain.levels.map((option) => (
                                <option key={option} value={option}>
                                    {option}
                                </option>
                            ))}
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
                            {domain.types.map((option) => (
                                <option key={option} value={option}>
                                    {option}
                                </option>
                            ))}
                        </select>
                    </div>

                    <div className="sm:col-span-2">
                        <label className={labelClass} htmlFor="techstack">
                            {domain.skillsLabel}
                        </label>
                        <input
                            id="techstack"
                            value={techstack}
                            onChange={(e) => setTechstack(e.target.value)}
                            placeholder={domain.skillsPlaceholder}
                            className={fieldClass}
                        />
                        <div className="flex flex-wrap items-center gap-2 mt-2">
                            {domain.skillSuggestions.map((skill) => {
                                const isActive = selectedSkills.some(
                                    (item) => item.toLowerCase() === skill.toLowerCase()
                                );

                                return (
                                    <button
                                        key={skill}
                                        type="button"
                                        onClick={() => toggleSkill(skill)}
                                        aria-pressed={isActive}
                                        className={`text-xs px-3 min-h-9 rounded-full border transition ${
                                            isActive
                                                ? "border-cyan-400 bg-cyan-400/15 text-cyan-200"
                                                : "border-slate-700/60 bg-slate-900/60 text-slate-400 hover:border-slate-500"
                                        }`}
                                    >
                                        {skill}
                                    </button>
                                );
                            })}
                        </div>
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
                    className="mt-6 w-full sm:w-auto px-8 min-h-12 bg-gradient-to-r from-cyan-500 to-purple-600 text-white font-semibold rounded-xl shadow-lg hover:shadow-cyan-500/25 active:scale-[0.99] transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed"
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
