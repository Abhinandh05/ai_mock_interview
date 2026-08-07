import React from 'react'
import Agent from "@/components/Agent";
import GenerateInterviewForm from "@/components/GenerateInterviewForm";
import {getCurrentUser} from "@/lib/action/auth.action";

const Page = async () => {
    const user = await getCurrentUser();
    return (
        <>
            <div className='flex flex-col gap-1'>
                <h2>Interview Generation</h2>
                <p className='text-sm text-light-400'>
                    Talk it through, or type the brief below — either way you get a full
                    question set.
                </p>
            </div>

            <Agent userName={user?.name ?? "Candidate"} userId={user?.id} type='generate' />
            <GenerateInterviewForm userId={user?.id} />
        </>
    )
}
export default Page
