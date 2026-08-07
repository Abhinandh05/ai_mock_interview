import React from 'react'
import dayjs from "dayjs";
import Image from "next/image";
import {cn, getInterviewCover} from "@/lib/utils";
import {Button} from "@/components/ui/button";
import Link from "next/link";
import InterviewSkills from "@/components/InterviewSkills";

const scoreColor = (score: number) =>
    score >= 70 ? "text-success-100" : score >= 40 ? "text-primary-200" : "text-destructive-100";

const InterviewCard = ({id, category = "tech", role, type, techstack, createdAt, coverImage, feedback = null}:
InterviewCardProps) => {

    const normalizedType = /mix/gi.test(type) ? "Mixed" : type;
    const formattedDate = dayjs(feedback?.createdAt || createdAt || Date.now()).format("MMM D, YYYY");

    return (
        <div className='card-border w-[360px] max-sm:w-full min-h-96  '>
            <div className='card-interview'>

                <div>
                    <div className='absolute top-0 right-0 w-fit px-4 py-2 rounded-bl-lg bg-light-600'>
                        <p className='badge-text'>
                            {category === "mba" ? `MBA · ${normalizedType}` : normalizedType}
                        </p>
                    </div>
                    <Image src={coverImage || getInterviewCover(id)} alt='coverImage'
                           width={90}
                           height={90}
                           className='rounded-full object-fit size-[90px]'
                    />
                    <h3 className='mt-5 capitalize '>
                        {role} Interview
                    </h3>

                    <div className='felx flex-row gap-5 mt-3'>
                        <div className='flex flex-row gap-2 '>
                            <Image src="/calendar.svg" alt='Calendar'
                                   width={22}
                                   height={22} />
                            <p>{formattedDate}</p>
                        </div>

                        <div className='flex flex-row gap-2 items-center'>
                            <Image src='/star.svg' alt='starimage' width={22} height={22}/>

                            <p className={cn(feedback && scoreColor(feedback.totalScore))}>
                                {feedback ? `${feedback.totalScore}/100` : "-----/100"}
                            </p>
                        </div>

                    </div>
                    <p className='line-clamp-2 mt-5 '>{feedback?.finalAssessment || "You haven't taken this interview yet. Take it now to improve your skills"}</p>
                </div>

                <div className='flex flex-row justify-between '>
                    <InterviewSkills category={category} skills={techstack} />
                    <Button className={feedback ? 'btn-secondary' : 'btn-primary'}>
                        <Link href={feedback
                        ? `/interview/${id}/feedback`:
                            `/interview/${id}`
                        }>
                            {feedback ? 'Check Feedback' : 'View Interview'}
                        </Link>
                    </Button>
                </div>

            </div>
        </div>
    )
}
export default InterviewCard
