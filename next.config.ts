import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // PDF 라우트가 런타임에 fs 로 읽는 한글 폰트를 서버리스 번들에 포함
  outputFileTracingIncludes: {
    "/api/pdf": ["./src/lib/pdf/fonts/**"],
  },
};

export default nextConfig;
