/** @type {import('next').NextConfig} */
const API = process.env.INPLAY_API_ORIGIN || "http://127.0.0.1:8000";

const nextConfig = {
  reactStrictMode: false,
  // 关闭压缩：避免代理把 SSE 攒成一批（工程架构设计 17.6 第 44 条）
  compress: false,
  transpilePackages: ["@inplay/story-schema"],
  experimental: {
    proxyTimeout: 30 * 60 * 1000,
    // 浏览器里切回首页等动态页面时每次都重新取（Next 14 默认会复用 30 秒内的旧页面，删掉的故事还会出现在首页精选里）
    staleTimes: { dynamic: 0 },
  },
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${API}/api/:path*` }];
  },
};

export default nextConfig;
