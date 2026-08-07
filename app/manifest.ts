import type { MetadataRoute } from "next";

/**
 * Served by Next at /manifest.webmanifest.
 *
 * `display: standalone` is what makes an installed VocalHire open without the
 * browser chrome; `id` keeps an update from being treated as a second app.
 */
export default function manifest(): MetadataRoute.Manifest {
    return {
        id: "/",
        name: "VocalHire — AI Mock Interviews",
        short_name: "VocalHire",
        description:
            "Practice real interview questions with an AI interviewer and get instant, scored feedback.",
        start_url: "/",
        scope: "/",
        display: "standalone",
        orientation: "portrait",
        background_color: "#08090D",
        theme_color: "#08090D",
        categories: ["education", "productivity", "business"],
        icons: [
            {
                src: "/icons/icon-192.png",
                sizes: "192x192",
                type: "image/png",
                purpose: "any",
            },
            {
                src: "/icons/icon-512.png",
                sizes: "512x512",
                type: "image/png",
                purpose: "any",
            },
            {
                src: "/icons/icon-maskable-192.png",
                sizes: "192x192",
                type: "image/png",
                purpose: "maskable",
            },
            {
                src: "/icons/icon-maskable-512.png",
                sizes: "512x512",
                type: "image/png",
                purpose: "maskable",
            },
        ],
        shortcuts: [
            {
                name: "Start an interview",
                short_name: "Interview",
                url: "/interview",
                icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }],
            },
        ],
    };
}
