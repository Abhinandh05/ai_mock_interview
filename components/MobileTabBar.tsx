"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, LogOut, Mic } from "lucide-react";
import { toast } from "sonner";

import { signOut } from "@/lib/action/auth.action";

const TABS = [
    { href: "/", label: "Home", icon: Home },
    { href: "/interview", label: "Practice", icon: Mic },
] as const;

/**
 * Bottom navigation, phones only — thumbs reach the bottom of a phone, not the
 * top. The desktop equivalent lives in the app bar.
 *
 * It hides itself during a live call (/interview/<id>) so the call controls own
 * the bottom of the screen; the feedback route below it keeps the bar.
 */
const MobileTabBar = () => {
    const pathname = usePathname();

    const isLiveCall = /^\/interview\/[^/]+$/.test(pathname);
    if (isLiveCall) return null;

    const handleLogout = async () => {
        await signOut();
        toast.success("Logout successful!");
        window.location.href = "/sign-in";
    };

    return (
        <nav className="tab-bar" aria-label="Primary">
            {TABS.map(({ href, label, icon: Icon }) => {
                const isActive =
                    href === "/" ? pathname === "/" : pathname.startsWith(href);

                return (
                    <Link
                        key={href}
                        href={href}
                        data-active={isActive}
                        aria-current={isActive ? "page" : undefined}
                        className="tab-item"
                    >
                        <Icon className="size-5" strokeWidth={isActive ? 2.4 : 1.8} />
                        <span>{label}</span>
                    </Link>
                );
            })}

            <button type="button" onClick={handleLogout} className="tab-item">
                <LogOut className="size-5" strokeWidth={1.8} />
                <span>Sign out</span>
            </button>
        </nav>
    );
};

export default MobileTabBar;
