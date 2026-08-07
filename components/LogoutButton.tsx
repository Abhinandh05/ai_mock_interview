"use client";

import { LogOut } from "lucide-react";
import { toast } from "sonner";

import { signOut } from "@/lib/action/auth.action";

export const LogoutButton = () => {
    const handleLogout = async () => {
        await signOut();
        toast.success("Logout successful!");
        window.location.href = "/sign-in";
    };

    return (
        <button
            onClick={handleLogout}
            className="inline-flex items-center gap-2 rounded-full bg-dark-200 px-5 min-h-11 text-sm font-semibold text-primary-200 transition-colors hover:bg-dark-200/80 active:bg-dark-200/70"
        >
            <LogOut className="size-4" />
            Logout
        </button>
    );
};
