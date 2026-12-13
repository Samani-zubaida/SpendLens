import { describe, expect, it } from "vitest";
import { z } from "zod";
import { cn } from "@/lib/utils";

describe("Phase 1 foundation setup", () => {
  it("resolves @/ alias and merges Tailwind utility classes", () => {
    expect(cn("px-2 py-1", "px-4")).toBe("py-1 px-4");
  });

  it("validates structured input with Zod", () => {
    const schema = z.object({
      app: z.literal("SpendLens"),
      vendor: z.literal("Meterline"),
    });

    expect(schema.parse({ app: "SpendLens", vendor: "Meterline" })).toEqual({
      app: "SpendLens",
      vendor: "Meterline",
    });
  });
});
