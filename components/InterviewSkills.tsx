import React from 'react'
import DisplayTechicons from "@/components/DisplayTechicons";

/**
 * A stack has logos; a specialisation does not.
 *
 * Running "Marketing" or "Supply Chain" through the devicon lookup only ever
 * comes back with the generic fallback icon, so MBA interviews show their focus
 * areas as text instead.
 */
const InterviewSkills = ({
    category,
    skills,
}: {
    category?: "tech" | "mba";
    skills: string[];
}) => {
    if (category !== "mba") {
        return <DisplayTechicons techStack={skills} />;
    }

    return (
        <div className='flex flex-row flex-wrap gap-2 items-center'>
            {skills.slice(0, 3).map((skill) => (
                <span
                    key={skill}
                    className='text-xs px-3 py-1 rounded-full bg-dark-200 text-light-400 capitalize'
                >
                    {skill}
                </span>
            ))}
        </div>
    );
};

export default InterviewSkills;
