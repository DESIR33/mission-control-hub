
CREATE TABLE public.hermes_settings (
  user_id UUID NOT NULL PRIMARY KEY,
  system_prompt TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.hermes_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users select own hermes settings"
ON public.hermes_settings FOR SELECT TO authenticated
USING (auth.uid() = user_id);

CREATE POLICY "Users insert own hermes settings"
ON public.hermes_settings FOR INSERT TO authenticated
WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users update own hermes settings"
ON public.hermes_settings FOR UPDATE TO authenticated
USING (auth.uid() = user_id);

CREATE POLICY "Users delete own hermes settings"
ON public.hermes_settings FOR DELETE TO authenticated
USING (auth.uid() = user_id);

CREATE TRIGGER update_hermes_settings_updated_at
BEFORE UPDATE ON public.hermes_settings
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
