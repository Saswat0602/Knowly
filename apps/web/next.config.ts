import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  ...(process.env.NEXT_OUTPUT === 'standalone' ? { output: 'standalone' } : {}),
  transpilePackages: ['@knowly/ui', '@knowly/shared', '@knowly/config'],
  reactStrictMode: true,
};

export default nextConfig;

