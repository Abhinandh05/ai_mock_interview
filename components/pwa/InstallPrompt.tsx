"use client";

import { useEffect, useState } from "react";
import Image from "next/image";

interface BeforeInstallPromptEvent extends Event {
    prompt: () => Promise<void>;
    userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const DISMISS_KEY = "vocalhire:install-dismissed";

/**
 * "Add to Home Screen" sheet.
 *
 * Chromium fires `beforeinstallprompt` and gives us a real install button.
 * iOS Safari fires nothing and installs only through the Share menu, so it
 * gets a short instruction card instead. Either way the sheet appears once and
 * stays dismissed.
 */
const InstallPrompt = () => {
    const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
    const [showIosHint, setShowIosHint] = useState(false);
    const [visible, setVisible] = useState(false);

    useEffect(() => {
        if (typeof window === "undefined") return;

        const isStandalone =
            window.matchMedia("(display-mode: standalone)").matches ||
            // iOS reports installed state on navigator, not via display-mode.
            (window.navigator as Navigator & { standalone?: boolean }).standalone === true;

        if (isStandalone) return;
        if (window.localStorage.getItem(DISMISS_KEY) === "1") return;

        const onBeforeInstall = (event: Event) => {
            event.preventDefault();
            setDeferred(event as BeforeInstallPromptEvent);
            setVisible(true);
        };

        const onInstalled = () => {
            setVisible(false);
            window.localStorage.setItem(DISMISS_KEY, "1");
        };

        window.addEventListener("beforeinstallprompt", onBeforeInstall);
        window.addEventListener("appinstalled", onInstalled);

        const ua = window.navigator.userAgent;
        const isIos = /iphone|ipad|ipod/i.test(ua);
        const isSafari = /safari/i.test(ua) && !/crios|fxios|edgios/i.test(ua);

        // Give the page a beat to settle before sliding a sheet over it.
        const timer = isIos && isSafari
            ? window.setTimeout(() => {
                  setShowIosHint(true);
                  setVisible(true);
              }, 2500)
            : undefined;

        return () => {
            window.removeEventListener("beforeinstallprompt", onBeforeInstall);
            window.removeEventListener("appinstalled", onInstalled);
            if (timer) window.clearTimeout(timer);
        };
    }, []);

    const dismiss = () => {
        setVisible(false);
        window.localStorage.setItem(DISMISS_KEY, "1");
    };

    const install = async () => {
        if (!deferred) return;

        await deferred.prompt();
        await deferred.userChoice;
        setDeferred(null);
        dismiss();
    };

    if (!visible) return null;

    return (
        <div className="install-sheet animate-slide-up">
            <div className="card-border rounded-2xl">
                <div className="dark-gradient rounded-2xl p-4 flex items-start gap-3">
                    <div className="shrink-0 rounded-xl bg-dark-200 p-2">
                        <Image src="/logo.svg" alt="" width={28} height={28} />
                    </div>

                    <div className="min-w-0 flex-1">
                        <p className="font-semibold text-white text-sm">Install VocalHire</p>

                        {showIosHint ? (
                            <p className="text-xs text-light-400 mt-1 leading-relaxed">
                                Tap <span className="text-light-100">Share</span>, then{" "}
                                <span className="text-light-100">Add to Home Screen</span> to
                                practise full screen.
                            </p>
                        ) : (
                            <p className="text-xs text-light-400 mt-1 leading-relaxed">
                                Add it to your home screen for a full-screen, app-like
                                interview.
                            </p>
                        )}

                        <div className="flex items-center gap-2 mt-3">
                            {!showIosHint && (
                                <button
                                    type="button"
                                    onClick={install}
                                    className="rounded-full bg-primary-200 text-dark-100 text-xs font-bold px-4 py-2 min-h-9"
                                >
                                    Install
                                </button>
                            )}
                            <button
                                type="button"
                                onClick={dismiss}
                                className="rounded-full bg-dark-200 text-light-100 text-xs font-semibold px-4 py-2 min-h-9"
                            >
                                {showIosHint ? "Got it" : "Not now"}
                            </button>
                        </div>
                    </div>

                    <button
                        type="button"
                        onClick={dismiss}
                        aria-label="Dismiss"
                        className="shrink-0 text-light-400 text-lg leading-none px-2 py-1"
                    >
                        ×
                    </button>
                </div>
            </div>
        </div>
    );
};

export default InstallPrompt;
