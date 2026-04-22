-- Recreate view with security_invoker so RLS of underlying table applies to the caller
DROP VIEW IF EXISTS public.video_queue;
CREATE VIEW public.video_queue
WITH (security_invoker = true)
AS SELECT * FROM public.content_pipeline;