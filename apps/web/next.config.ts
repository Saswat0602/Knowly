import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: ['@knowly/ui', '@knowly/shared', '@knowly/config'],
  reactStrictMode: true,
};

export default nextConfig;

