"use client";

import { useEffect } from "react";

/**
 * Registers /sw.js once the page is idle.
 *
 * Registration is skipped in development: the dev server rebuilds chunks on
 * every edit, and a worker holding the old ones serves stale JS.
 */
const ServiceWorkerRegister = () => {
    useEffect(() => {
        if (process.env.NODE_ENV !== "production") return;
        if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;

        const register = () => {
            navigator.serviceWorker
                .register("/sw.js", { scope: "/" })
                .then((registration) => {
                    // A worker waiting behind the active one means a new build
                    // shipped — take it now so the next navigation is current.
                    if (registration.waiting) {
                        registration.waiting.postMessage("SKIP_WAITING");
                    }

                    registration.addEventListener("updatefound", () => {
                        const installing = registration.installing;
                        if (!installing) return;

                        installing.addEventListener("statechange", () => {
                            if (
                                installing.state === "installed" &&
                                navigator.serviceWorker.controller
                            ) {
                                installing.postMessage("SKIP_WAITING");
                            }
                        });
                    });
                })
                .catch((error) => {
                    console.error("Service worker registration failed:", error);
                });
        };

        if (document.readyState === "complete") {
            register();
        } else {
            window.addEventListener("load", register);
            return () => window.removeEventListener("load", register);
        }
    }, []);

    return null;
};

export default ServiceWorkerRegister;
