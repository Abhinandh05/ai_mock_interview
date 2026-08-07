import React from 'react'
import dayjs from "dayjs";
import Image from "next/image";
import {cn, getInterviewCover} from "@/lib/utils";
import Link from "next/link";
import InterviewSkills from "@/components/InterviewSkills";

const scoreColor = (score: number) =>
    score >= 70 ? "text-success-100" : score >= 40 ? "text-primary-200" : "text-destructive-100";

const InterviewCard = ({id, category = "tech", role, type, techstack, createdAt, coverImage, feedback = null}:
InterviewCardProps) => {

    const normalizedType = /mix/gi.test(type) ? "Mixed" : type;
    const formattedDate = dayjs(feedback?.createdAt || createdAt || Date.now()).format("MMM D, YYYY");

    return (
        <div className='card-border min-h-full'>
            <div className='card-interview'>

                <div>
                    <div className='absolute top-0 right-0 w-fit px-3 py-1.5 rounded-bl-lg bg-light-600 sm:px-4 sm:py-2'>
                        <p className='badge-text'>
                            {category === "mba" ? `MBA · ${normalizedType}` : normalizedType}
                        </p>
                    </div>
                    <Image src={coverImage || getInterviewCover(id)} alt='coverImage'
                           width={90}
                           height={90}
                           className='rounded-full object-cover size-14 sm:size-[90px]'
                    />
                    <h3 className='mt-4 capitalize pr-20 sm:mt-5'>
                        {role} Interview
                    </h3>

                    <div className='flex flex-row flex-wrap items-center gap-x-5 gap-y-2 mt-3'>
                        <div className='flex flex-row gap-2 items-center'>
                            <Image src="/calendar.svg" alt='Calendar'
                                   width={22}
                                   height={22}
                                   className='size-5' />
                            <p className='text-sm'>{formattedDate}</p>
                        </div>

                        <div className='flex flex-row gap-2 items-center'>
                            <Image src='/star.svg' alt='starimage' width={22} height={22} className='size-5'/>

                            <p className={cn('text-sm', feedback && scoreColor(feedback.totalScore))}>
                                {feedback ? `${feedback.totalScore}/100` : "-----/100"}
                            </p>
                        </div>

                    </div>
                    <p className='line-clamp-2 mt-4 text-sm sm:text-base'>{feedback?.finalAssessment || "You haven't taken this interview yet. Take it now to improve your skills"}</p>
                </div>

                <div className='flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between'>
                    <InterviewSkills category={category} skills={techstack} />

                    {/* The link is the button — nesting an <a> inside <button>
                        gave a control that keyboards and screen readers could
                        not reach reliably. */}
                    <Link
                        href={feedback ? `/interview/${id}/feedback` : `/interview/${id}`}
                        className={cn(
                            'inline-flex items-center justify-center rounded-full px-5 min-h-11 text-sm font-bold transition-colors w-full sm:w-fit',
                            feedback
                                ? 'bg-dark-200 text-primary-200 hover:bg-dark-200/80 active:bg-dark-200/70'
                                : 'bg-primary-200 text-dark-100 hover:bg-primary-200/80 active:bg-primary-200/70'
                        )}
                    >
                        {feedback ? 'Check Feedback' : 'View Interview'}
                    </Link>
                </div>

            </div>
        </div>
    )
}
export default InterviewCard
