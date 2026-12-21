import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: ['@afterhours/shared'],
  reactStrictMode: true,
};

export default nextConfig;
