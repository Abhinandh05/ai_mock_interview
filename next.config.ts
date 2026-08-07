import type { NextConfig } from "next";

const nextConfig: NextConfig = {
 eslint: {
     ignoreDuringBuilds: true,
 },
    typescript:{
     ignoreBuildErrors: true,
    },
    // Mongoose loads drivers dynamically — keep it out of the server bundle.
    serverExternalPackages: ["mongoose"],
};

export default nextConfig;
