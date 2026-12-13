-- SpendLens Phase 6: Core Persistence, Rate Limiting & Gemini Budget Guard
-- Target: PostgreSQL / Supabase
-- Note: Apply via Supabase Dashboard SQL Editor or `supabase db push` before enabling database-backed routes.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ============================================================================
-- 1. Reports (Non-PII cost intelligence snapshots)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id TEXT NOT NULL UNIQUE,
  idempotency_key TEXT UNIQUE,
  schema_version TEXT NOT NULL DEFAULT '1.0',
  title TEXT,
  workloads JSONB NOT NULL,
  optimization_settings JSONB NOT NULL,
  calculation_results JSONB NOT NULL,
  calculation_date DATE NOT NULL,
  total_current_monthly_spend NUMERIC(14, 4) NOT NULL CHECK (total_current_monthly_spend >= 0),
  total_optimized_monthly_spend NUMERIC(14, 4) NOT NULL CHECK (total_optimized_monthly_spend >= 0),
  total_monthly_savings NUMERIC(14, 4) NOT NULL CHECK (total_monthly_savings >= 0),
  savings_percentage NUMERIC(6, 2) NOT NULL CHECK (savings_percentage >= 0 AND savings_percentage <= 100),
  has_incomplete_pricing BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT reports_public_id_length CHECK (char_length(public_id) BETWEEN 12 AND 64),
  CONSTRAINT reports_workloads_nonempty_array CHECK (
    jsonb_typeof(workloads) = 'array' AND jsonb_array_length(workloads) >= 1
  ),
  CONSTRAINT reports_settings_object CHECK (jsonb_typeof(optimization_settings) = 'object'),
  CONSTRAINT reports_results_object CHECK (jsonb_typeof(calculation_results) = 'object')
);

CREATE INDEX IF NOT EXISTS reports_created_at_idx ON public.reports (created_at DESC);
CREATE INDEX IF NOT EXISTS reports_public_id_idx ON public.reports (public_id);

ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- 2. Leads (Private contact data isolated from public report snapshots)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.leads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id UUID NOT NULL REFERENCES public.reports(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  company TEXT,
  job_role TEXT,
  reported_monthly_ai_spend_usd NUMERIC(14, 2) CHECK (
    reported_monthly_ai_spend_usd IS NULL OR reported_monthly_ai_spend_usd >= 0
  ),
  email_delivery_status TEXT NOT NULL DEFAULT 'pending' CHECK (
    email_delivery_status IN ('pending', 'sent', 'failed')
  ),
  email_message_id TEXT,
  email_error_code TEXT,
  email_error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT leads_report_id_unique UNIQUE (report_id),
  CONSTRAINT leads_email_format CHECK (
    char_length(email) BETWEEN 3 AND 320 AND position('@' in email) > 1
  ),
  CONSTRAINT leads_company_length CHECK (company IS NULL OR char_length(company) <= 160),
  CONSTRAINT leads_job_role_length CHECK (job_role IS NULL OR char_length(job_role) <= 120)
);

CREATE INDEX IF NOT EXISTS leads_email_idx ON public.leads (lower(email));
CREATE INDEX IF NOT EXISTS leads_created_at_idx ON public.leads (created_at DESC);

ALTER TABLE public.leads ENABLE ROW LEVEL SECURITY;

-- Explicit zero-public-access policy: neither anon nor authenticated roles may read/write leads directly.
-- All reads/writes occur exclusively via server-side Supabase secret key.

-- ============================================================================
-- 3. Persistent Rate Limits (Multi-instance atomic sliding/fixed window)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.rate_limits (
  key TEXT PRIMARY KEY,
  request_count INTEGER NOT NULL CHECK (request_count >= 0),
  window_start TIMESTAMPTZ NOT NULL,
  window_ms INTEGER NOT NULL CHECK (window_ms >= 1000),
  expires_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS rate_limits_expires_at_idx ON public.rate_limits (expires_at);

ALTER TABLE public.rate_limits ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.consume_rate_limit(
  p_key TEXT,
  p_max_requests INTEGER,
  p_window_ms INTEGER,
  p_now TIMESTAMPTZ DEFAULT timezone('utc', now())
)
RETURNS TABLE (
  allowed BOOLEAN,
  request_count INTEGER,
  remaining INTEGER,
  reset_at TIMESTAMPTZ,
  retry_after_seconds INTEGER
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.rate_limits%ROWTYPE;
  v_next_expires TIMESTAMPTZ;
  v_next_count INTEGER;
  v_retry INTEGER;
BEGIN
  IF p_max_requests < 1 THEN
    RAISE EXCEPTION 'p_max_requests must be >= 1';
  END IF;
  IF p_window_ms < 1000 THEN
    RAISE EXCEPTION 'p_window_ms must be >= 1000';
  END IF;

  INSERT INTO public.rate_limits (key, request_count, window_start, window_ms, expires_at, updated_at)
  VALUES (
    p_key,
    0,
    p_now,
    p_window_ms,
    p_now + (p_window_ms * INTERVAL '1 millisecond'),
    p_now
  )
  ON CONFLICT (key) DO NOTHING;

  SELECT *
  INTO v_row
  FROM public.rate_limits
  WHERE key = p_key
  FOR UPDATE;

  IF v_row.expires_at <= p_now THEN
    v_next_count := 1;
    v_next_expires := p_now + (p_window_ms * INTERVAL '1 millisecond');

    UPDATE public.rate_limits
    SET request_count = v_next_count,
        window_start = p_now,
        window_ms = p_window_ms,
        expires_at = v_next_expires,
        updated_at = p_now
    WHERE key = p_key;

    RETURN QUERY SELECT
      TRUE,
      v_next_count,
      GREATEST(0, p_max_requests - v_next_count),
      v_next_expires,
      0;
    RETURN;
  END IF;

  IF v_row.request_count >= p_max_requests THEN
    v_retry := GREATEST(
      1,
      CEIL(EXTRACT(EPOCH FROM (v_row.expires_at - p_now)))::INTEGER
    );

    RETURN QUERY SELECT
      FALSE,
      v_row.request_count,
      0,
      v_row.expires_at,
      v_retry;
    RETURN;
  END IF;

  v_next_count := v_row.request_count + 1;

  UPDATE public.rate_limits
  SET request_count = v_next_count,
      updated_at = p_now
  WHERE key = p_key;

  RETURN QUERY SELECT
    TRUE,
    v_next_count,
    GREATEST(0, p_max_requests - v_next_count),
    v_row.expires_at,
    0;
END;
$$;

REVOKE ALL ON FUNCTION public.consume_rate_limit(TEXT, INTEGER, INTEGER, TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_rate_limit(TEXT, INTEGER, INTEGER, TIMESTAMPTZ) TO service_role;

-- ============================================================================
-- 4. Persistent Gemini Daily Budget & Usage Reservations
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.gemini_daily_budgets (
  usage_date DATE PRIMARY KEY,
  daily_cap_usd NUMERIC(12, 6) NOT NULL CHECK (daily_cap_usd > 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

ALTER TABLE public.gemini_daily_budgets ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.gemini_usage (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id TEXT NOT NULL UNIQUE,
  usage_date DATE NOT NULL REFERENCES public.gemini_daily_budgets(usage_date) ON DELETE RESTRICT,
  model_id TEXT NOT NULL,
  reserved_amount_usd NUMERIC(12, 6) NOT NULL CHECK (reserved_amount_usd >= 0),
  actual_cost_usd NUMERIC(12, 6) CHECK (actual_cost_usd IS NULL OR actual_cost_usd >= 0),
  status TEXT NOT NULL CHECK (
    status IN ('reserved', 'reconciled', 'released', 'failed_conservatively_billed')
  ),
  input_tokens INTEGER CHECK (input_tokens IS NULL OR input_tokens >= 0),
  output_tokens INTEGER CHECK (output_tokens IS NULL OR output_tokens >= 0),
  usage_metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  reconciled_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS gemini_usage_date_status_idx
  ON public.gemini_usage (usage_date, status);
CREATE INDEX IF NOT EXISTS gemini_usage_created_at_idx
  ON public.gemini_usage (created_at DESC);

ALTER TABLE public.gemini_usage ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.reserve_gemini_budget(
  p_request_id TEXT,
  p_usage_date DATE,
  p_model_id TEXT,
  p_reserved_usd NUMERIC,
  p_daily_cap_usd NUMERIC,
  p_metadata JSONB DEFAULT '{}'::jsonb
)
RETURNS TABLE (
  allowed BOOLEAN,
  committed_usd NUMERIC,
  cap_usd NUMERIC,
  remaining_usd NUMERIC
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_committed NUMERIC(12, 6);
  v_cap NUMERIC(12, 6);
BEGIN
  IF p_reserved_usd < 0 THEN
    RAISE EXCEPTION 'p_reserved_usd must be >= 0';
  END IF;
  IF p_daily_cap_usd <= 0 THEN
    RAISE EXCEPTION 'p_daily_cap_usd must be > 0';
  END IF;

  INSERT INTO public.gemini_daily_budgets (usage_date, daily_cap_usd, updated_at)
  VALUES (p_usage_date, p_daily_cap_usd, timezone('utc', now()))
  ON CONFLICT (usage_date) DO NOTHING;

  -- Serialize all concurrent budget reservations for the same UTC day
  SELECT daily_cap_usd
  INTO v_cap
  FROM public.gemini_daily_budgets
  WHERE usage_date = p_usage_date
  FOR UPDATE;

  -- Respect tighter configured cap while persisting latest env cap if changed
  v_cap := p_daily_cap_usd;
  UPDATE public.gemini_daily_budgets
  SET daily_cap_usd = v_cap,
      updated_at = timezone('utc', now())
  WHERE usage_date = p_usage_date;

  SELECT COALESCE(SUM(
    CASE
      WHEN status = 'reserved' THEN reserved_amount_usd
      WHEN status IN ('reconciled', 'failed_conservatively_billed') THEN COALESCE(actual_cost_usd, reserved_amount_usd)
      ELSE 0
    END
  ), 0)
  INTO v_committed
  FROM public.gemini_usage
  WHERE usage_date = p_usage_date;

  IF v_committed >= v_cap OR (v_committed + p_reserved_usd) > v_cap THEN
    RETURN QUERY SELECT
      FALSE,
      v_committed,
      v_cap,
      GREATEST(0::NUMERIC, v_cap - v_committed);
    RETURN;
  END IF;

  INSERT INTO public.gemini_usage (
    request_id,
    usage_date,
    model_id,
    reserved_amount_usd,
    actual_cost_usd,
    status,
    usage_metadata
  )
  VALUES (
    p_request_id,
    p_usage_date,
    p_model_id,
    p_reserved_usd,
    NULL,
    'reserved',
    COALESCE(p_metadata, '{}'::jsonb)
  );

  v_committed := v_committed + p_reserved_usd;

  RETURN QUERY SELECT
    TRUE,
    v_committed,
    v_cap,
    GREATEST(0::NUMERIC, v_cap - v_committed);
END;
$$;

CREATE OR REPLACE FUNCTION public.reconcile_gemini_budget(
  p_request_id TEXT,
  p_status TEXT,
  p_actual_cost_usd NUMERIC,
  p_input_tokens INTEGER,
  p_output_tokens INTEGER,
  p_usage_metadata JSONB,
  p_daily_cap_usd NUMERIC
)
RETURNS TABLE (
  committed_usd NUMERIC,
  cap_usd NUMERIC,
  remaining_usd NUMERIC
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_usage_date DATE;
  v_committed NUMERIC(12, 6);
BEGIN
  IF p_status NOT IN ('reconciled', 'released', 'failed_conservatively_billed') THEN
    RAISE EXCEPTION 'Invalid reconciliation status: %', p_status;
  END IF;

  SELECT usage_date
  INTO v_usage_date
  FROM public.gemini_usage
  WHERE request_id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Gemini usage reservation % not found', p_request_id;
  END IF;

  PERFORM 1
  FROM public.gemini_daily_budgets
  WHERE usage_date = v_usage_date
  FOR UPDATE;

  UPDATE public.gemini_usage
  SET status = p_status,
      actual_cost_usd = GREATEST(0::NUMERIC, p_actual_cost_usd),
      input_tokens = p_input_tokens,
      output_tokens = p_output_tokens,
      usage_metadata = COALESCE(usage_metadata, '{}'::jsonb) || COALESCE(p_usage_metadata, '{}'::jsonb),
      reconciled_at = timezone('utc', now())
  WHERE request_id = p_request_id;

  SELECT COALESCE(SUM(
    CASE
      WHEN status = 'reserved' THEN reserved_amount_usd
      WHEN status IN ('reconciled', 'failed_conservatively_billed') THEN COALESCE(actual_cost_usd, reserved_amount_usd)
      ELSE 0
    END
  ), 0)
  INTO v_committed
  FROM public.gemini_usage
  WHERE usage_date = v_usage_date;

  RETURN QUERY SELECT
    v_committed,
    p_daily_cap_usd,
    GREATEST(0::NUMERIC, p_daily_cap_usd - v_committed);
END;
$$;

CREATE OR REPLACE FUNCTION public.get_gemini_daily_budget_status(
  p_usage_date DATE,
  p_daily_cap_usd NUMERIC
)
RETURNS TABLE (
  committed_usd NUMERIC,
  cap_usd NUMERIC,
  remaining_usd NUMERIC
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_committed NUMERIC(12, 6);
BEGIN
  SELECT COALESCE(SUM(
    CASE
      WHEN status = 'reserved' THEN reserved_amount_usd
      WHEN status IN ('reconciled', 'failed_conservatively_billed') THEN COALESCE(actual_cost_usd, reserved_amount_usd)
      ELSE 0
    END
  ), 0)
  INTO v_committed
  FROM public.gemini_usage
  WHERE usage_date = p_usage_date;

  RETURN QUERY SELECT
    v_committed,
    p_daily_cap_usd,
    GREATEST(0::NUMERIC, p_daily_cap_usd - v_committed);
END;
$$;

REVOKE ALL ON FUNCTION public.reserve_gemini_budget(TEXT, DATE, TEXT, NUMERIC, NUMERIC, JSONB) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.reconcile_gemini_budget(TEXT, TEXT, NUMERIC, INTEGER, INTEGER, JSONB, NUMERIC) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_gemini_daily_budget_status(DATE, NUMERIC) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.reserve_gemini_budget(TEXT, DATE, TEXT, NUMERIC, NUMERIC, JSONB) TO service_role;
GRANT EXECUTE ON FUNCTION public.reconcile_gemini_budget(TEXT, TEXT, NUMERIC, INTEGER, INTEGER, JSONB, NUMERIC) TO service_role;
GRANT EXECUTE ON FUNCTION public.get_gemini_daily_budget_status(DATE, NUMERIC) TO service_role;
