import React from 'react'
import Link from "next/link";
import Image from "next/image";

import InterviewCard from "@/components/InterviewCard";
import {
    getCurrentUser,
} from "@/lib/action/auth.action";
import {
    getFeedbacksByUserId,
    getInterviewsByUserId,
    getLatestInterviews,
} from "@/lib/action/general.action";

/** Empty states read better as a card than as a stray line of text. */
const EmptyState = ({ children }: { children: React.ReactNode }) => (
    <div className='card-border'>
        <div className='dark-gradient rounded-2xl px-5 py-6 text-center'>
            <p className='text-sm text-light-400 leading-relaxed'>{children}</p>
        </div>
    </div>
);

const Page = async () => {
    const user = await getCurrentUser();

    if (!user) {
        return (
            <div className="flex flex-col items-center gap-4 text-center mt-10">
                <p>Please sign in to view your interviews.</p>
                <Link
                    href="/sign-in"
                    className="inline-flex items-center justify-center rounded-full bg-primary-200 px-6 min-h-11 text-sm font-bold text-dark-100"
                >
                    Go to Sign In
                </Link>
            </div>
        );
    }

    const [userInterviews, latestInterviews, feedbacks] = await Promise.all([
        getInterviewsByUserId(user.id),
        getLatestInterviews({ userId: user.id }),
        getFeedbacksByUserId(user.id),
    ]);

    // An interview counts as "history" once it has feedback — that is the point
    // where the call ended and the transcript was scored.
    const feedbackByInterviewId = new Map(
        feedbacks.map((feedback) => [feedback.interviewId, feedback])
    );

    const completedInterviews = (userInterviews ?? []).filter((interview) =>
        feedbackByInterviewId.has(interview.id)
    );
    const pendingInterviews = (userInterviews ?? []).filter(
        (interview) => !feedbackByInterviewId.has(interview.id)
    );

    const scores = completedInterviews.map(
        (interview) => feedbackByInterviewId.get(interview.id)!.totalScore
    );
    const averageScore = scores.length
        ? Math.round(scores.reduce((sum, score) => sum + score, 0) / scores.length)
        : 0;
    const bestScore = scores.length ? Math.max(...scores) : 0;

    const hasHistory = completedInterviews.length > 0;
    const hasPendingInterviews = pendingInterviews.length > 0;
    const hasUpcomingInterviews = latestInterviews && latestInterviews.length > 0;

    const stats = [
        { label: "Interviews taken", value: `${completedInterviews.length}`, tone: "text-white" },
        { label: "Average score", value: `${averageScore}/100`, tone: "text-primary-200" },
        { label: "Best score", value: `${bestScore}/100`, tone: "text-success-100" },
    ];

    return (
        <>
            <section className='card-cta'>
                <div className="flex flex-col gap-4 w-full md:max-w-lg">
                    <h2>Get Interview Ready with AI-Powered Practice &amp; Feedback</h2>
                    <p className="text-sm sm:text-base lg:text-lg">
                        Practice on real interview questions &amp; get instant feedback
                    </p>
                    <Link
                        href='/interview'
                        className="inline-flex items-center justify-center rounded-full bg-primary-200 px-6 min-h-12 text-sm font-bold text-dark-100 transition-colors hover:bg-primary-200/80 active:bg-primary-200/70 w-full sm:w-fit"
                    >
                        Start an Interview
                    </Link>
                </div>

                <Image
                    src="/robot.png"
                    alt=""
                    height={400}
                    width={400}
                    className='hidden md:block md:w-56 lg:w-[400px] h-auto'
                />
            </section>

            <section id='history' className='flex flex-col gap-4 sm:gap-6 scroll-mt-20'>
                <div className='flex flex-row items-center justify-between gap-3'>
                    <h2>Interview History</h2>
                    {hasHistory && (
                        <p className='text-light-400 text-xs sm:text-sm whitespace-nowrap'>
                            {completedInterviews.length} completed
                        </p>
                    )}
                </div>

                {hasHistory ? (
                    <>
                        <div className='stat-strip'>
                            {stats.map((stat) => (
                                <div key={stat.label} className='stat-card'>
                                    <div className='dark-gradient rounded-2xl px-4 py-3 min-h-full sm:px-6 sm:py-4'>
                                        <p className='text-light-400 text-xs sm:text-sm'>{stat.label}</p>
                                        <p className={`text-xl font-bold mt-1 sm:text-2xl ${stat.tone}`}>
                                            {stat.value}
                                        </p>
                                    </div>
                                </div>
                            ))}
                        </div>

                        <div className='interviews-section'>
                            {completedInterviews.map((interview) => (
                                <InterviewCard
                                    {...interview}
                                    feedback={feedbackByInterviewId.get(interview.id)}
                                    key={interview.id}
                                />
                            ))}
                        </div>
                    </>
                ) : (
                    <EmptyState>
                        You haven&apos;t completed any interviews yet. Finish one to see your
                        score and feedback here.
                    </EmptyState>
                )}
            </section>

            <section className='flex flex-col gap-4 sm:gap-6'>
                <h2>Your Interviews</h2>
                {hasPendingInterviews ? (
                    <div className='interviews-section'>
                        {pendingInterviews.map((interview) => (
                            <InterviewCard {...interview} key={interview.id} />
                        ))}
                    </div>
                ) : (
                    <EmptyState>No interviews waiting to be taken.</EmptyState>
                )}
            </section>

            <section className='flex flex-col gap-4 sm:gap-6'>
                <h2>Take an Interview</h2>
                {hasUpcomingInterviews ? (
                    <div className='interviews-section'>
                        {latestInterviews?.map((interview) => (
                            <InterviewCard {...interview} key={interview.id} />
                        ))}
                    </div>
                ) : (
                    <EmptyState>There are no new interviews available.</EmptyState>
                )}
            </section>
        </>
    );
};

export default Page;
