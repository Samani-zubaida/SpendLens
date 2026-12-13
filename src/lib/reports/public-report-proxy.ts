import { NextResponse } from "next/server";
import {
  checkPublicReportExists,
  isValidPublicReportId,
  type PublicReportExistenceOutcome,
} from "./public-report";

export type PublicReportProxyDecision =
  | { action: "next" }
  | { action: "rewrite_not_found"; destinationPath: "/report-not-found"; status: 404 };

export function extractPublicReportIdFromPath(pathname: string): string | null {
  const match = /^\/report\/([^/]+)\/?$/.exec(pathname);
  if (!match || !match[1]) {
    return null;
  }
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
}

export async function decidePublicReportProxyAction(
  pathname: string,
  checkExists: (publicId: string) => Promise<PublicReportExistenceOutcome> = checkPublicReportExists
): Promise<PublicReportProxyDecision> {
  const publicId = extractPublicReportIdFromPath(pathname);
  if (!publicId) {
    return { action: "next" };
  }

  // Fast format rejection avoids unnecessary DB queries on malformed IDs
  if (!isValidPublicReportId(publicId)) {
    return {
      action: "rewrite_not_found",
      destinationPath: "/report-not-found",
      status: 404,
    };
  }

  const outcome = await checkExists(publicId);
  if (outcome.status === "not_found") {
    return {
      action: "rewrite_not_found",
      destinationPath: "/report-not-found",
      status: 404,
    };
  }

  // On "found" or "error", proceed to /report/[publicId] so found pages render
  // and DB outages surface the graceful service-unavailable card rather than a false 404.
  return { action: "next" };
}

export async function executePublicReportProxy(params: {
  requestUrl: string;
  pathname: string;
  checkExists?: (publicId: string) => Promise<PublicReportExistenceOutcome>;
}): Promise<NextResponse> {
  const decision = await decidePublicReportProxyAction(
    params.pathname,
    params.checkExists
  );

  if (decision.action === "rewrite_not_found") {
    return NextResponse.rewrite(
      new URL(decision.destinationPath, params.requestUrl),
      { status: decision.status }
    );
  }

  return NextResponse.next();
}
