import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: [
    "@classtalk-lens/database",
    "@classtalk-lens/domain",
    "@classtalk-lens/text-parser",
  ],
};

export default nextConfig;
