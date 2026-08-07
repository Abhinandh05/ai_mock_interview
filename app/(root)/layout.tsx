import React, { ReactNode } from "react";
import Link from "next/link";
import Image from "next/image";
import { redirect } from "next/navigation";

import { isAuthenticated } from "@/lib/action/auth.action";
import { LogoutButton } from "@/components/LogoutButton";
import MobileTabBar from "@/components/MobileTabBar";

const RootLayout = async ({ children }: { children: ReactNode }) => {
    const isUserAuthenticated = await isAuthenticated();

    if (!isUserAuthenticated) redirect("/sign-in");

    return (
        <div className="min-h-dvh safe-px">
            <header className="app-bar">
                <div className="app-bar-inner">
                    <Link href="/" className="flex items-center gap-2 py-2 min-h-11">
                        <Image
                            src="/logo.svg"
                            alt="VocalHire"
                            width={32}
                            height={28}
                            className="size-7 sm:size-9"
                            priority
                        />
                        <span className="text-primary-100 font-semibold tracking-tight text-base sm:text-xl">
                            VOCAL HIRE
                        </span>
                    </Link>

                    {/* Phones get sign-out in the tab bar instead. */}
                    <div className="hidden md:flex">
                        <LogoutButton />
                    </div>
                </div>
            </header>

            <main className="root-layout">{children}</main>

            <MobileTabBar />
        </div>
    );
};

export default RootLayout;
