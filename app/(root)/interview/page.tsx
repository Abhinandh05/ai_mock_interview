import React from 'react'
import Agent from "@/components/Agent";
import GenerateInterviewForm from "@/components/GenerateInterviewForm";
import {getCurrentUser} from "@/lib/action/auth.action";

const Page = async () => {
    const user = await getCurrentUser();
    return (
        <>
            <h3>Interview Generation</h3>
            <Agent userName={user?.name ?? "Candidate"} userId={user?.id} type='generate' />
            <GenerateInterviewForm userId={user?.id} />
        </>
    )
}
export default Page
