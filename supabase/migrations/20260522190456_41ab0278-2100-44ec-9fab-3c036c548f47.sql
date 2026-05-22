
CREATE TABLE public.hermes_conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  title text NOT NULL DEFAULT 'New chat',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_hermes_conversations_user ON public.hermes_conversations(user_id, updated_at DESC);

ALTER TABLE public.hermes_conversations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users view own hermes conversations" ON public.hermes_conversations
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users insert own hermes conversations" ON public.hermes_conversations
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users update own hermes conversations" ON public.hermes_conversations
  FOR UPDATE TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users delete own hermes conversations" ON public.hermes_conversations
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

CREATE TRIGGER trg_hermes_conversations_updated_at
  BEFORE UPDATE ON public.hermes_conversations
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TABLE public.hermes_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES public.hermes_conversations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  role text NOT NULL CHECK (role IN ('user','assistant','system')),
  content text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_hermes_messages_conversation ON public.hermes_messages(conversation_id, created_at ASC);

ALTER TABLE public.hermes_messages ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users view own hermes messages" ON public.hermes_messages
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users insert own hermes messages" ON public.hermes_messages
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users delete own hermes messages" ON public.hermes_messages
  FOR DELETE TO authenticated USING (auth.uid() = user_id);
