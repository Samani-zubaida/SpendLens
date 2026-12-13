import type { NextRequest } from "next/server";
import { executePublicReportProxy } from "@/lib/reports/public-report-proxy";

export const config = {
  matcher: ["/report/:publicId"],
};

export async function proxy(request: NextRequest) {
  return executePublicReportProxy({
    requestUrl: request.url,
    pathname: request.nextUrl.pathname,
  });
}
