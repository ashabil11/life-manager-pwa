-- Migration: Shared Events & Public Read-Only Share Link (SECURITY DEFINER RPC)
-- Allows sharing split-bill event breakdowns & real-time payment status without exposing private tables

CREATE TABLE IF NOT EXISTS public.shared_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  share_token TEXT NOT NULL UNIQUE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  total_amount NUMERIC NOT NULL DEFAULT 0,
  people_count INTEGER NOT NULL DEFAULT 2,
  include_self BOOLEAN NOT NULL DEFAULT true,
  per_person_amount NUMERIC NOT NULL DEFAULT 0,
  items_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  payment_info TEXT,
  is_public BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_shared_events_share_token
  ON public.shared_events (share_token);

CREATE INDEX IF NOT EXISTS idx_shared_events_user_workspace
  ON public.shared_events (user_id, workspace_id);

ALTER TABLE public.shared_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can manage own or workspace shared_events" ON public.shared_events;
CREATE POLICY "Users can manage own or workspace shared_events"
  ON public.shared_events
  FOR ALL
  TO authenticated
  USING (
    user_id = auth.uid()
    OR (
      workspace_id IS NOT NULL
      AND workspace_id IN (
        SELECT wm.workspace_id
        FROM public.workspace_members wm
        WHERE wm.user_id = auth.uid()
      )
    )
  )
  WITH CHECK (
    user_id = auth.uid()
    OR (
      workspace_id IS NOT NULL
      AND workspace_id IN (
        SELECT wm.workspace_id
        FROM public.workspace_members wm
        WHERE wm.user_id = auth.uid()
      )
    )
  );

-- Link debts to shared_events for real-time payment status
ALTER TABLE public.debts
  ADD COLUMN IF NOT EXISTS shared_event_id UUID REFERENCES public.shared_events(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_debts_shared_event_id
  ON public.debts (shared_event_id)
  WHERE shared_event_id IS NOT NULL;

-- Secure public RPC (SECURITY DEFINER): only returns safe fields for public shared events
CREATE OR REPLACE FUNCTION public.get_public_shared_event(p_token TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_event public.shared_events%ROWTYPE;
  v_members JSONB;
BEGIN
  IF p_token IS NULL OR length(trim(p_token)) = 0 THEN
    RETURN NULL;
  END IF;

  SELECT *
  INTO v_event
  FROM public.shared_events
  WHERE share_token = trim(p_token)
    AND is_public = true
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'name', d.person_name,
        'total_amount', COALESCE(d.amount, 0),
        'paid_amount', COALESCE(d.paid_amount, 0),
        'is_paid', (d.status = 'paid')
      )
      ORDER BY d.created_at ASC
    ),
    '[]'::jsonb
  )
  INTO v_members
  FROM public.debts d
  WHERE d.shared_event_id = v_event.id;

  RETURN jsonb_build_object(
    'title', v_event.title,
    'total_amount', v_event.total_amount,
    'people_count', v_event.people_count,
    'include_self', v_event.include_self,
    'per_person_amount', v_event.per_person_amount,
    'items_json', COALESCE(v_event.items_json, '[]'::jsonb),
    'payment_info', v_event.payment_info,
    'created_at', v_event.created_at,
    'members', v_members
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_public_shared_event(TEXT) TO anon, authenticated;
