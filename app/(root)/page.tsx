import React from 'react'
import { Button } from "@/components/ui/button";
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

const Page = async () => {
    const user = await getCurrentUser();

    if (!user) {
        return (
            <div className="text-center mt-10">
                <p>Please sign in to view your interviews.</p>
                <Link href="/sign-in">
                    <Button className="mt-4">Go to Sign In</Button>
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

    return (
        <>
            <section className='card-cta mt-5'>
                <div className="flex flex-col gap-6 max-w-lg">
                    <h2>Get Interview Ready with AI-Powered Practice & Feedback</h2>
                    <p className="text-lg">
                        Practice on real interview questions & get instant feedback
                    </p>
                    <Button asChild className="btn-primary max-sm:w-full">
                        <Link href='/interview'>Start an Interview</Link>
                    </Button>
                </div>
                <Image
                    src="/robot.png"
                    alt="robo-kuttan"
                    height={400}
                    width={400}
                    className='max-sm:hidden'
                />
            </section>

            <section className='flex flex-col gap-6 mt-8'>
                <div className='flex flex-row items-center justify-between gap-4 flex-wrap'>
                    <h2>Interview History</h2>
                    {hasHistory && (
                        <p className='text-light-400 text-sm'>
                            {completedInterviews.length} completed
                        </p>
                    )}
                </div>

                {hasHistory ? (
                    <>
                        <div className='flex flex-row gap-4 flex-wrap'>
                            <div className='card-border flex-1 min-w-[180px]'>
                                <div className='dark-gradient rounded-2xl px-6 py-4 min-h-full'>
                                    <p className='text-light-400 text-sm'>Interviews taken</p>
                                    <p className='text-2xl font-bold mt-1'>{completedInterviews.length}</p>
                                </div>
                            </div>
                            <div className='card-border flex-1 min-w-[180px]'>
                                <div className='dark-gradient rounded-2xl px-6 py-4 min-h-full'>
                                    <p className='text-light-400 text-sm'>Average score</p>
                                    <p className='text-2xl font-bold mt-1 text-primary-200'>{averageScore}/100</p>
                                </div>
                            </div>
                            <div className='card-border flex-1 min-w-[180px]'>
                                <div className='dark-gradient rounded-2xl px-6 py-4 min-h-full'>
                                    <p className='text-light-400 text-sm'>Best score</p>
                                    <p className='text-2xl font-bold mt-1 text-success-100'>{bestScore}/100</p>
                                </div>
                            </div>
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
                    <p>You haven&apos;t completed any interviews yet. Finish one to see your score and feedback here.</p>
                )}
            </section>

            <section className='flex flex-col gap-6 mt-8'>
                <h2>Your Interviews</h2>
                <div className='interviews-section'>
                    {hasPendingInterviews ? (
                        pendingInterviews.map((interview) => (
                            <InterviewCard {...interview} key={interview.id} />
                        ))
                    ) : (
                        <p>No interviews waiting to be taken.</p>
                    )}
                </div>
            </section>

            <section className='flex flex-col gap-6 mt-8'>
                <h2>Take an Interview</h2>
                <div className='interviews-section'>
                    {hasUpcomingInterviews ? (
                        latestInterviews?.map((interview) => (
                            <InterviewCard {...interview} key={interview.id} />
                        ))
                    ) : (
                        <p>There are no new interviews available.</p>
                    )}
                </div>
            </section>
        </>
    );
};

export default Page;
