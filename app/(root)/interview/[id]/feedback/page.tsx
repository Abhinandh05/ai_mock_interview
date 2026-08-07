import React from "react";
import { getCurrentUser } from "@/lib/action/auth.action";
import { getFeedbackByInterviewId, getInterviewById } from "@/lib/action/general.action";
import { redirect } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import dayjs from "dayjs";

const Page = async ({ params }: RouteParams) => {
    const { id } = await params;
    const user = await getCurrentUser();

    if (!user) {
        console.warn("No user found — redirecting.");
        redirect("/");
    }

    const interview = await getInterviewById(id);
    if (!interview) {
        console.warn("Interview not found — redirecting.");
        redirect("/");
    }

    const feedback = await getFeedbackByInterviewId({
        interviewId: id,
        userId: user.id,
    });

    if (!feedback) {
        console.warn("No feedback found — redirecting.");
        redirect("/");
    }

    return (
        <section className="section-feedback">
            <div className="flex flex-col gap-3 text-center">
                <h1 className="text-2xl font-semibold sm:text-3xl lg:text-4xl">
                    Feedback — <span className="capitalize">{interview.role}</span> Interview
                </h1>

                {/* Score first: on a phone this is the line people scroll for. */}
                <div className="card-border mx-auto w-full max-w-sm">
                    <div className="dark-gradient rounded-2xl px-5 py-4 flex flex-col items-center gap-1">
                        <div className="flex items-center gap-2">
                            <Image src="/star.svg" width={22} height={22} alt="" className="size-5" />
                            <span className="text-xs uppercase tracking-wider text-light-400">
                                Overall impression
                            </span>
                        </div>
                        <p className="text-3xl font-bold text-primary-200">
                            {feedback.totalScore}
                            <span className="text-base font-normal text-light-400">/100</span>
                        </p>
                        <div className="flex items-center gap-2 mt-1">
                            <Image src="/calendar.svg" width={22} height={22} alt="" className="size-4" />
                            <p className="text-xs text-light-400">
                                {dayjs(feedback.createdAt).format("MMM D, YYYY h:mm A")}
                            </p>
                        </div>
                    </div>
                </div>
            </div>

            <hr className="border-white/10" />

            <p className="text-base sm:text-lg">{feedback.finalAssessment}</p>

            <div className="flex flex-col gap-4">
                <h2>Breakdown of the Interview</h2>
                {feedback.categoryScores?.map((category, index) => (
                    <div key={index} className="card-border">
                        <div className="dark-gradient rounded-2xl px-4 py-4 sm:px-5">
                            <p className="font-bold text-base">
                                {index + 1}. {category.name}{" "}
                                <span className="text-primary-200">({category.score}/100)</span>
                            </p>
                            {/* Progress bar reads faster than the number on a small screen. */}
                            <div className="h-1.5 w-full rounded-full bg-dark-200 mt-2 overflow-hidden">
                                <div
                                    className="h-full rounded-full bg-primary-200"
                                    style={{ width: `${Math.max(0, Math.min(100, category.score))}%` }}
                                />
                            </div>
                            <p className="text-sm mt-3 leading-relaxed sm:text-base">{category.comment}</p>
                        </div>
                    </div>
                ))}
            </div>

            <div className="flex flex-col gap-3">
                <h3>Strengths</h3>
                <ul className="space-y-2 text-sm sm:text-base">
                    {feedback.strengths?.map((strength, index) => (
                        <li key={index}>{strength}</li>
                    ))}
                </ul>
            </div>

            <div className="flex flex-col gap-3">
                <h3>Areas for Improvement</h3>
                <ul className="space-y-2 text-sm sm:text-base">
                    {feedback.areasForImprovement?.map((area, index) => (
                        <li key={index}>{area}</li>
                    ))}
                </ul>
            </div>

            <div className="buttons">
                <Button asChild className="btn-secondary sm:flex-1">
                    <Link href="/">Back to dashboard</Link>
                </Button>

                <Button asChild className="btn-primary sm:flex-1">
                    <Link href={`/interview/${id}`}>Retake Interview</Link>
                </Button>
            </div>
        </section>
    );
};

export default Page;
