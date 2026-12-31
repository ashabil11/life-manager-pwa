-- Migration: Add show_surplus boolean to public.shared_events and return it in get_public_shared_event RPC

ALTER TABLE public.shared_events
  ADD COLUMN IF NOT EXISTS show_surplus BOOLEAN NOT NULL DEFAULT false;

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
    'show_surplus', COALESCE(v_event.show_surplus, false),
    'created_at', v_event.created_at,
    'members', v_members
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_public_shared_event(TEXT) TO anon, authenticated;
