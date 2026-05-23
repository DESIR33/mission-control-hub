
-- Pending deletions queue
CREATE TABLE public.pending_deletions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  entity_type text NOT NULL CHECK (entity_type IN ('task','contact','company','weekly_report')),
  entity_id uuid NOT NULL,
  entity_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  reason text,
  requested_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  requested_by_label text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  decided_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  decided_at timestamptz,
  decision_note text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_pending_deletions_workspace_status
  ON public.pending_deletions(workspace_id, status, created_at DESC);

ALTER TABLE public.pending_deletions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Members read pending deletions"
  ON public.pending_deletions FOR SELECT
  TO authenticated
  USING (public.is_workspace_member(workspace_id));

CREATE POLICY "Members create pending deletions"
  ON public.pending_deletions FOR INSERT
  TO authenticated
  WITH CHECK (public.is_workspace_member(workspace_id));

CREATE POLICY "Operators+ update pending deletions"
  ON public.pending_deletions FOR UPDATE
  TO authenticated
  USING (public.get_workspace_role(workspace_id) IN ('admin','operator'))
  WITH CHECK (public.get_workspace_role(workspace_id) IN ('admin','operator'));

-- Approve: soft-delete the target row, mark request approved.
CREATE OR REPLACE FUNCTION public.approve_pending_deletion(p_id uuid)
RETURNS public.pending_deletions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  rec public.pending_deletions;
BEGIN
  SELECT * INTO rec FROM public.pending_deletions WHERE id = p_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pending deletion not found';
  END IF;
  IF public.get_workspace_role(rec.workspace_id) NOT IN ('admin','operator') THEN
    RAISE EXCEPTION 'Insufficient permissions';
  END IF;
  IF rec.status <> 'pending' THEN
    RAISE EXCEPTION 'Already decided';
  END IF;

  IF rec.entity_type = 'task' THEN
    UPDATE public.tasks SET status = 'cancelled', updated_at = now()
      WHERE id = rec.entity_id AND workspace_id = rec.workspace_id;
  ELSIF rec.entity_type = 'contact' THEN
    UPDATE public.contacts SET deleted_at = now(), updated_at = now()
      WHERE id = rec.entity_id AND workspace_id = rec.workspace_id;
  ELSIF rec.entity_type = 'company' THEN
    UPDATE public.companies SET deleted_at = now(), updated_at = now()
      WHERE id = rec.entity_id AND workspace_id = rec.workspace_id;
  ELSIF rec.entity_type = 'weekly_report' THEN
    DELETE FROM public.weekly_reports
      WHERE id = rec.entity_id AND workspace_id = rec.workspace_id;
  END IF;

  UPDATE public.pending_deletions
    SET status = 'approved', decided_by = auth.uid(), decided_at = now()
    WHERE id = p_id
    RETURNING * INTO rec;
  RETURN rec;
END;
$$;

CREATE OR REPLACE FUNCTION public.reject_pending_deletion(p_id uuid, p_reason text DEFAULT NULL)
RETURNS public.pending_deletions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  rec public.pending_deletions;
BEGIN
  SELECT * INTO rec FROM public.pending_deletions WHERE id = p_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pending deletion not found';
  END IF;
  IF public.get_workspace_role(rec.workspace_id) NOT IN ('admin','operator') THEN
    RAISE EXCEPTION 'Insufficient permissions';
  END IF;
  IF rec.status <> 'pending' THEN
    RAISE EXCEPTION 'Already decided';
  END IF;

  UPDATE public.pending_deletions
    SET status = 'rejected', decided_by = auth.uid(), decided_at = now(), decision_note = p_reason
    WHERE id = p_id
    RETURNING * INTO rec;
  RETURN rec;
END;
$$;
