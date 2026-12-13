import { z } from "zod";

export const PROVIDER_IDS = [
  "openai",
  "anthropic",
  "google",
  "mistral",
  "deepseek",
  "together",
] as const;

export const ProviderIdSchema = z.enum(PROVIDER_IDS, {
  error:
    "Unsupported provider. Choose one of: openai, anthropic, google, mistral, deepseek, together.",
});

export type ProviderId = z.infer<typeof ProviderIdSchema>;

export const PROVIDER_LABELS: Record<ProviderId, string> = {
  openai: "OpenAI",
  anthropic: "Anthropic",
  google: "Google Gemini",
  mistral: "Mistral",
  deepseek: "DeepSeek",
  together: "Together AI (Open-Weight)",
};
