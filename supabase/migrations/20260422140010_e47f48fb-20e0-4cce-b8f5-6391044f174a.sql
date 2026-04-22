-- 1. Rename
ALTER TABLE public.video_queue RENAME TO content_pipeline;

-- 2. New columns
ALTER TABLE public.content_pipeline
  ADD COLUMN IF NOT EXISTS content_type TEXT NOT NULL DEFAULT 'video',
  ADD COLUMN IF NOT EXISTS published_url TEXT,
  ADD COLUMN IF NOT EXISTS body_markdown TEXT,
  ADD COLUMN IF NOT EXISTS word_count INTEGER,
  ADD COLUMN IF NOT EXISTS newsletter_issue_id UUID REFERENCES public.newsletter_issues(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS external_id TEXT,
  ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'manual';

-- 3. Constraints
ALTER TABLE public.content_pipeline
  DROP CONSTRAINT IF EXISTS content_pipeline_content_type_check;
ALTER TABLE public.content_pipeline
  ADD CONSTRAINT content_pipeline_content_type_check
  CHECK (content_type IN ('video','medium_article','linkedin_article','x_article','newsletter_issue'));

ALTER TABLE public.content_pipeline
  DROP CONSTRAINT IF EXISTS content_pipeline_source_check;
ALTER TABLE public.content_pipeline
  ADD CONSTRAINT content_pipeline_source_check
  CHECK (source IN ('manual','beehiiv','medium','linkedin','x','youtube'));

-- 4. Indexes
CREATE INDEX IF NOT EXISTS idx_content_pipeline_content_type
  ON public.content_pipeline(workspace_id, content_type);
CREATE INDEX IF NOT EXISTS idx_content_pipeline_newsletter
  ON public.content_pipeline(newsletter_issue_id) WHERE newsletter_issue_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_content_pipeline_external
  ON public.content_pipeline(workspace_id, content_type, external_id)
  WHERE external_id IS NOT NULL;

-- 5. Backward-compatible view
CREATE OR REPLACE VIEW public.video_queue AS
  SELECT * FROM public.content_pipeline;

-- 6. Newsletter sync trigger
CREATE OR REPLACE FUNCTION public.sync_newsletter_issue_to_pipeline()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_status TEXT;
  v_pub_date DATE;
  v_meta JSONB;
BEGIN
  v_status := CASE
    WHEN NEW.status IN ('confirmed','sent','published') OR NEW.publish_date IS NOT NULL OR NEW.sent_at IS NOT NULL THEN 'published'
    WHEN NEW.status = 'scheduled' OR NEW.scheduled_at IS NOT NULL THEN 'scheduled'
    WHEN NEW.status = 'draft' THEN 'editing'
    ELSE 'idea'
  END;

  v_pub_date := COALESCE(NEW.publish_date::date, NEW.scheduled_at::date, NEW.sent_at::date);
  v_meta := jsonb_build_object('platforms', ARRAY['newsletter']);

  INSERT INTO public.content_pipeline (
    workspace_id, title, description, status, priority,
    content_type, source, external_id, newsletter_issue_id,
    published_url, scheduled_date, metadata
  )
  VALUES (
    NEW.workspace_id,
    COALESCE(NEW.subject, NEW.name, 'Untitled Issue'),
    NULL,
    v_status,
    'medium',
    'newsletter_issue',
    'beehiiv',
    NEW.beehiiv_post_id,
    NEW.id,
    NEW.web_url,
    v_pub_date,
    v_meta
  )
  ON CONFLICT (workspace_id, content_type, external_id) WHERE external_id IS NOT NULL
  DO UPDATE SET
    title = EXCLUDED.title,
    status = EXCLUDED.status,
    published_url = EXCLUDED.published_url,
    scheduled_date = EXCLUDED.scheduled_date,
    newsletter_issue_id = EXCLUDED.newsletter_issue_id,
    updated_at = now();

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_newsletter_to_pipeline ON public.newsletter_issues;
CREATE TRIGGER trg_sync_newsletter_to_pipeline
AFTER INSERT OR UPDATE ON public.newsletter_issues
FOR EACH ROW
EXECUTE FUNCTION public.sync_newsletter_issue_to_pipeline();

-- 7. Backfill
INSERT INTO public.content_pipeline (
  workspace_id, title, status, priority,
  content_type, source, external_id, newsletter_issue_id,
  published_url, scheduled_date, metadata
)
SELECT
  ni.workspace_id,
  COALESCE(ni.subject, ni.name, 'Untitled Issue'),
  CASE
    WHEN ni.status IN ('confirmed','sent','published') OR ni.publish_date IS NOT NULL OR ni.sent_at IS NOT NULL THEN 'published'
    WHEN ni.status = 'scheduled' OR ni.scheduled_at IS NOT NULL THEN 'scheduled'
    WHEN ni.status = 'draft' THEN 'editing'
    ELSE 'idea'
  END,
  'medium',
  'newsletter_issue',
  'beehiiv',
  ni.beehiiv_post_id,
  ni.id,
  ni.web_url,
  COALESCE(ni.publish_date::date, ni.scheduled_at::date, ni.sent_at::date),
  jsonb_build_object('platforms', ARRAY['newsletter'])
FROM public.newsletter_issues ni
WHERE ni.beehiiv_post_id IS NOT NULL
ON CONFLICT (workspace_id, content_type, external_id) WHERE external_id IS NOT NULL DO NOTHING;