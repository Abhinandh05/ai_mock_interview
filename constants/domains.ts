/**
 * The catalogue behind role selection.
 *
 * An interview belongs to a domain — a tech role is prepared from a tech stack,
 * an MBA role from a specialisation — and the two need different roles, levels,
 * focus types and question styles. Keeping all of that in one place means the
 * form, the API route and the prompt agree on what a valid combination is.
 */

export type InterviewCategory = "tech" | "mba";

export interface RoleGroup {
    group: string;
    roles: string[];
}

export interface DomainConfig {
    id: InterviewCategory;
    label: string;
    blurb: string;
    roleGroups: RoleGroup[];
    levels: string[];
    types: string[];
    defaultRole: string;
    defaultLevel: string;
    defaultType: string;
    /** The interview stores both under `techstack`; only the framing differs. */
    skillsLabel: string;
    skillsPlaceholder: string;
    skillSuggestions: string[];
}

export const TECH_DOMAIN: DomainConfig = {
    id: "tech",
    label: "Tech",
    blurb: "Engineering, data and product roles — questions built around your stack.",
    roleGroups: [
        {
            group: "Software Engineering",
            roles: [
                "Frontend Developer",
                "Backend Developer",
                "Full Stack Developer",
                "Mobile App Developer",
                "Software Engineer",
                "Embedded Systems Engineer",
            ],
        },
        {
            group: "Data and AI",
            roles: [
                "Data Analyst",
                "Data Engineer",
                "Data Scientist",
                "Machine Learning Engineer",
                "AI Engineer",
            ],
        },
        {
            group: "Infrastructure and Quality",
            roles: [
                "DevOps Engineer",
                "Cloud Engineer",
                "Site Reliability Engineer",
                "QA Automation Engineer",
                "Cybersecurity Analyst",
            ],
        },
        {
            group: "Design and Product",
            roles: [
                "UI UX Designer",
                "Product Designer",
                "Technical Product Manager",
            ],
        },
    ],
    levels: ["Intern", "Junior", "Mid", "Senior", "Lead"],
    types: ["Technical", "Behavioural", "System Design", "Mixed"],
    defaultRole: "Frontend Developer",
    defaultLevel: "Mid",
    defaultType: "Mixed",
    skillsLabel: "Tech stack",
    skillsPlaceholder: "React, TypeScript, Node",
    skillSuggestions: [
        "React",
        "TypeScript",
        "Node",
        "Next.js",
        "Python",
        "Java",
        "SQL",
        "AWS",
        "Docker",
        "MongoDB",
    ],
};

export const MBA_DOMAIN: DomainConfig = {
    id: "mba",
    label: "MBA / Management",
    blurb:
        "Placement and management roles — HR, case, guesstimate and domain questions.",
    roleGroups: [
        {
            group: "Marketing and Sales",
            roles: [
                "Marketing Manager",
                "Brand Manager",
                "Digital Marketing Manager",
                "Market Research Analyst",
                "Sales Manager",
                "Business Development Manager",
                "Category Manager",
            ],
        },
        {
            group: "Finance",
            roles: [
                "Financial Analyst",
                "Investment Banking Analyst",
                "Equity Research Analyst",
                "Corporate Finance Manager",
                "Credit Analyst",
                "Risk Analyst",
                "Treasury Analyst",
            ],
        },
        {
            group: "Consulting and Strategy",
            roles: [
                "Management Consultant",
                "Strategy Manager",
                "Business Analyst",
                "Operations Consultant",
                "Chief of Staff",
            ],
        },
        {
            group: "Operations and Supply Chain",
            roles: [
                "Operations Manager",
                "Supply Chain Manager",
                "Procurement Manager",
                "Logistics Manager",
                "Plant Operations Manager",
            ],
        },
        {
            group: "Human Resources",
            roles: [
                "HR Manager",
                "HR Business Partner",
                "Talent Acquisition Specialist",
                "Compensation and Benefits Analyst",
                "Learning and Development Manager",
            ],
        },
        {
            group: "General Management and Product",
            roles: [
                "Product Manager",
                "Program Manager",
                "Management Trainee",
                "General Manager",
                "Entrepreneur or Founders Office",
            ],
        },
    ],
    levels: [
        "MBA Fresher (Campus Placement)",
        "Summer Internship",
        "Entry Level",
        "Mid",
        "Senior",
    ],
    types: [
        "HR and Personal",
        "Case Study",
        "Guesstimate",
        "Domain Knowledge",
        "Behavioural",
        "Business Awareness",
        "Mixed",
    ],
    defaultRole: "Management Consultant",
    defaultLevel: "MBA Fresher (Campus Placement)",
    defaultType: "Mixed",
    skillsLabel: "Specialisation and focus areas",
    skillsPlaceholder: "Marketing, Strategy, Business Analytics",
    skillSuggestions: [
        "Marketing",
        "Finance",
        "Human Resources",
        "Operations",
        "Strategy",
        "Business Analytics",
        "Supply Chain",
        "Entrepreneurship",
        "International Business",
        "Product Management",
    ],
};

export const DOMAINS: DomainConfig[] = [TECH_DOMAIN, MBA_DOMAIN];

export const DEFAULT_CATEGORY: InterviewCategory = "tech";

/** Roles typed as free text still need a domain, so accept anything and default. */
export function normalizeCategory(value: unknown): InterviewCategory {
    return String(value ?? "").trim().toLowerCase() === "mba" ? "mba" : "tech";
}

export function getDomain(category: unknown): DomainConfig {
    return normalizeCategory(category) === "mba" ? MBA_DOMAIN : TECH_DOMAIN;
}

export function rolesForCategory(category: unknown): string[] {
    return getDomain(category).roleGroups.flatMap((group) => group.roles);
}

/**
 * Work out which domain a free-text role belongs to — the voice flow and the
 * Vapi webhook both hand us a role without ever naming a domain.
 */
export function inferCategoryFromRole(role: string): InterviewCategory {
    const needle = role.trim().toLowerCase();
    if (!needle) return DEFAULT_CATEGORY;

    if (rolesForCategory("mba").some((r) => r.toLowerCase() === needle)) return "mba";
    if (rolesForCategory("tech").some((r) => r.toLowerCase() === needle)) return "tech";

    const mbaHints = [
        "mba",
        "marketing",
        "brand",
        "sales",
        "finance",
        "financial",
        "investment",
        "equity",
        "credit",
        "consultant",
        "consulting",
        "strategy",
        "operations",
        "supply chain",
        "procurement",
        "logistics",
        "human resource",
        "hr ",
        "recruit",
        "talent",
        "management trainee",
        "business development",
        "general manager",
        "category manager",
    ];

    return mbaHints.some((hint) => needle.includes(hint)) ? "mba" : "tech";
}
