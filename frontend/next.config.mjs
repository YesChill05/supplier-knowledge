export default {
  devIndicators: false,
  experimental: { proxyTimeout: 180000, proxyClientMaxBodySize: "32mb" },
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: "http://127.0.0.1:8000/api/:path*",
      },
    ];
  },
};
