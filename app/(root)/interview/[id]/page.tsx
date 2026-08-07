import React from 'react'
import {getInterviewById} from "@/lib/action/general.action";
import {redirect} from "next/navigation";
import Image from "next/image";
import {getRandomInterviewCover} from "@/lib/utils";
import InterviewSkills from "@/components/InterviewSkills";
import Agent from "@/components/Agent";
import {getCurrentUser} from "@/lib/action/auth.action";

const Page = async ({ params }: RouteParams) => {

    const {id} = await params;
    const user = await getCurrentUser();
    const interview = await getInterviewById(id);

    if(!interview) redirect('/')

    return (
       <>
           <div className='flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4'>

               <div className='flex flex-row items-center gap-3 min-w-0'>
                   <Image src={getRandomInterviewCover()}
                          alt=""
                          width={40}
                          height={40}
                          className='rounded-full object-cover size-10 shrink-0'
                   />
                   <h3 className='capitalize min-w-0'>{interview.role} Interview</h3>
               </div>

               <div className='flex flex-row items-center justify-between gap-3 sm:justify-end'>
                   <InterviewSkills category={interview.category} skills={interview.techstack} />
                   <p className='bg-dark-200 px-3 py-1.5 rounded-lg h-fit capitalize text-xs whitespace-nowrap sm:px-4 sm:py-2 sm:text-sm'>{interview.type}</p>
               </div>

           </div>
           <Agent
               userName={user?.name ?? "Candidate"}
               userId={user?.id}
               interviewId={id}
               type="interview"
               questions={interview.questions} />
       </>
    )
}
export default Page
