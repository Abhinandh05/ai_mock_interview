import Image from "next/image";
import type { Metadata } from "next";

export const metadata: Metadata = {
    title: "Offline — VocalHire",
};

/**
 * The service worker serves this whenever a navigation fails.
 *
 * It sits outside the (root) group on purpose: that layout checks the session,
 * which needs a network round trip — exactly what is unavailable here.
 */
const OfflinePage = () => {
    return (
        <main className="min-h-dvh flex flex-col items-center justify-center gap-5 px-6 text-center safe-px">
            <Image src="/logo.svg" alt="VocalHire" width={56} height={49} priority />

            <div className="space-y-2">
                <h1 className="text-2xl font-semibold text-primary-100">You&apos;re offline</h1>
                <p className="text-sm text-light-400 max-w-xs mx-auto leading-relaxed">
                    VocalHire needs a connection to run a live interview. Reconnect and try
                    again — your saved interviews are waiting.
                </p>
            </div>

            <a
                href="/"
                className="rounded-full bg-primary-200 text-dark-100 font-bold text-sm px-6 min-h-11 flex items-center"
            >
                Try again
            </a>
        </main>
    );
};

export default OfflinePage;
