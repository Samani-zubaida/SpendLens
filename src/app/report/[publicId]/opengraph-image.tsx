import { ImageResponse } from "next/og";
import {
  buildPublicReportOgModel,
  getPublicReportByPublicId,
} from "@/lib/reports";

export const alt = "SpendLens LLM Cost Intelligence Report Preview";
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

export default async function OpenGraphImage({
  params,
}: {
  params: Promise<{ publicId: string }>;
}) {
  const { publicId } = await params;
  const outcome = await getPublicReportByPublicId(publicId);
  const model = buildPublicReportOgModel(outcome);

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          backgroundColor: "#0b0f19",
          color: "#f8fafc",
          padding: "56px 64px",
          fontFamily: "system-ui, -apple-system, Segoe UI, sans-serif",
        }}
      >
        {/* Top Branding & Pill */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            width: "100%",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "16px",
            }}
          >
            <div
              style={{
                width: "48px",
                height: "48px",
                borderRadius: "12px",
                backgroundColor: "#f8fafc",
                color: "#0b0f19",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "22px",
                fontWeight: 700,
              }}
            >
              SL
            </div>
            <div style={{ display: "flex", flexDirection: "column" }}>
              <span style={{ fontSize: "24px", fontWeight: 700 }}>
                SpendLens
              </span>
              <span style={{ fontSize: "14px", color: "#94a3b8" }}>
                LLM Cost Intelligence by Meterline
              </span>
            </div>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              borderRadius: "999px",
              border: "1px solid #334155",
              backgroundColor: "#111827",
              padding: "10px 20px",
              fontSize: "18px",
              color: "#34d399",
              fontWeight: 600,
            }}
          >
            {model.savingsPercentageLabel}
          </div>
        </div>

        {/* Center Title & Hero Savings */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "14px",
          }}
        >
          <div
            style={{
              fontSize: "34px",
              fontWeight: 700,
              color: "#f8fafc",
              lineHeight: 1.2,
            }}
          >
            {model.title}
          </div>
          <div
            style={{
              fontSize: "20px",
              color: "#94a3b8",
            }}
          >
            {model.subtitle}
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "baseline",
              gap: "18px",
              marginTop: "12px",
            }}
          >
            <span
              style={{
                fontSize: "22px",
                color: "#cbd5e1",
                fontWeight: 500,
              }}
            >
              Estimated Monthly Savings:
            </span>
            <span
              style={{
                fontSize: "62px",
                fontWeight: 800,
                color: "#34d399",
                lineHeight: 1,
              }}
            >
              {model.monthlySavingsLabel}
            </span>
          </div>
        </div>

        {/* Bottom KPI Strip & Disclaimer */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "18px",
          }}
        >
          <div
            style={{
              display: "flex",
              gap: "24px",
              width: "100%",
            }}
          >
            <div
              style={{
                flex: 1,
                display: "flex",
                flexDirection: "column",
                gap: "6px",
                backgroundColor: "#111827",
                border: "1px solid #1e293b",
                borderRadius: "14px",
                padding: "18px 24px",
              }}
            >
              <span style={{ fontSize: "16px", color: "#94a3b8" }}>
                Current Monthly Spend
              </span>
              <span style={{ fontSize: "30px", fontWeight: 700 }}>
                {model.currentSpendLabel}
              </span>
            </div>

            <div
              style={{
                flex: 1,
                display: "flex",
                flexDirection: "column",
                gap: "6px",
                backgroundColor: "#111827",
                border: "1px solid #1e293b",
                borderRadius: "14px",
                padding: "18px 24px",
              }}
            >
              <span style={{ fontSize: "16px", color: "#94a3b8" }}>
                Optimized Monthly Spend
              </span>
              <span
                style={{
                  fontSize: "30px",
                  fontWeight: 700,
                  color: "#34d399",
                }}
              >
                {model.optimizedSpendLabel}
              </span>
            </div>

            <div
              style={{
                flex: 1,
                display: "flex",
                flexDirection: "column",
                gap: "6px",
                backgroundColor: "#111827",
                border: "1px solid #1e293b",
                borderRadius: "14px",
                padding: "18px 24px",
              }}
            >
              <span style={{ fontSize: "16px", color: "#94a3b8" }}>
                Estimated Annual Savings
              </span>
              <span style={{ fontSize: "30px", fontWeight: 700 }}>
                {model.annualSavingsLabel}
              </span>
            </div>
          </div>

          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              fontSize: "15px",
              color: "#64748b",
            }}
          >
            <span>{model.metaLine}</span>
            <span>Deterministic pricing engine • Zero PII</span>
          </div>
        </div>
      </div>
    ),
    {
      ...size,
    }
  );
}
