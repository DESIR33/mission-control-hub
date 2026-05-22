import { useState, useRef, useEffect, FormEvent, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Alert, AlertTitle, AlertDescription } from "@/components/ui/alert";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Loader2,
  Send,
  Plus,
  MessageSquare,
  Trash2,
  Menu,
  AlertCircle,
  RefreshCw,
  Settings,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Sheet, SheetContent, SheetTrigger, SheetTitle } from "@/components/ui/sheet";
import { useIsMobile } from "@/hooks/use-mobile";
import { safeFormat } from "@/lib/date-utils";
import { toast } from "sonner";
import { z } from "zod";

const MAX_MESSAGE_LENGTH = 4000;
const MAX_MESSAGES_PER_REQUEST = 50;
const MAX_SYSTEM_PROMPT_LENGTH = 4000;

const DEFAULT_SYSTEM_PROMPT =
  "You are Hermes, the Hustling Labs orchestrator. Be concise, direct, and action-oriented. Use plain text unless markdown clearly helps. Ask a clarifying question only when truly blocked.";

const MessageSchema = z.object({
  role: z.enum(["system", "user", "assistant"]),
  content: z.string().min(1).max(MAX_MESSAGE_LENGTH),
});

const RequestBodySchema = z.object({
  messages: z.array(MessageSchema).min(1).max(MAX_MESSAGES_PER_REQUEST),
});

type Msg = { role: "user" | "assistant"; content: string };
type Conversation = { id: string; title: string; updated_at: string };

const db = supabase as any;

export default function HermesChatPage() {
  const { user } = useAuth();
  const isMobile = useIsMobile();
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [systemPrompt, setSystemPrompt] = useState<string>(DEFAULT_SYSTEM_PROMPT);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [draftPrompt, setDraftPrompt] = useState<string>("");
  const [savingPrompt, setSavingPrompt] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  const loadConversations = useCallback(async () => {
    if (!user) return;
    const { data } = await db
      .from("hermes_conversations")
      .select("id, title, updated_at")
      .eq("user_id", user.id)
      .order("updated_at", { ascending: false });
    setConversations(data || []);
  }, [user]);

  const loadSettings = useCallback(async () => {
    if (!user) return;
    const { data } = await db
      .from("hermes_settings")
      .select("system_prompt")
      .eq("user_id", user.id)
      .maybeSingle();
    const prompt = data?.system_prompt?.trim() ? data.system_prompt : DEFAULT_SYSTEM_PROMPT;
    setSystemPrompt(prompt);
  }, [user]);

  useEffect(() => {
    loadConversations();
    loadSettings();
  }, [loadConversations, loadSettings]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, loading]);

  const openConversation = async (id: string) => {
    setConversationId(id);
    setError(null);
    setSheetOpen(false);
    const { data } = await db
      .from("hermes_messages")
      .select("role, content")
      .eq("conversation_id", id)
      .order("created_at", { ascending: true });
    setMessages((data as Msg[]) || []);
  };

  const newConversation = () => {
    setConversationId(null);
    setMessages([]);
    setError(null);
    setSheetOpen(false);
  };

  const deleteConversation = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    await db.from("hermes_conversations").delete().eq("id", id);
    if (id === conversationId) newConversation();
    loadConversations();
  };

  const openSettings = () => {
    setDraftPrompt(systemPrompt);
    setSettingsOpen(true);
  };

  const saveSettings = async () => {
    if (!user) return;
    const trimmed = draftPrompt.trim();
    if (trimmed.length > MAX_SYSTEM_PROMPT_LENGTH) {
      toast.error(`System prompt must be ≤ ${MAX_SYSTEM_PROMPT_LENGTH} characters`);
      return;
    }
    setSavingPrompt(true);
    try {
      const { error: upsertErr } = await db
        .from("hermes_settings")
        .upsert(
          { user_id: user.id, system_prompt: trimmed },
          { onConflict: "user_id" }
        );
      if (upsertErr) throw upsertErr;
      setSystemPrompt(trimmed || DEFAULT_SYSTEM_PROMPT);
      toast.success("System prompt saved");
      setSettingsOpen(false);
    } catch (err: any) {
      toast.error(err?.message || "Failed to save");
    } finally {
      setSavingPrompt(false);
    }
  };

  const resetPromptToDefault = () => {
    setDraftPrompt(DEFAULT_SYSTEM_PROMPT);
  };

  const fetchAssistantReply = useCallback(
    async (convId: string, currentMessages: Msg[], assistantIndex: number) => {
      const sysPrompt = systemPrompt.trim();
      const payload = sysPrompt
        ? [{ role: "system" as const, content: sysPrompt }, ...currentMessages]
        : currentMessages;

      const parseResult = RequestBodySchema.safeParse({ messages: payload });
      if (!parseResult.success) {
        const issues = parseResult.error.issues.map((i) => i.message).join("; ");
        throw new Error(`Validation failed: ${issues}`);
      }

      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData.session?.access_token;
      if (!accessToken) throw new Error("Not authenticated");

      const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string;
      const res = await fetch(`${supabaseUrl}/functions/v1/hermes-proxy`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(parseResult.data),
      });

      if (!res.ok || !res.body) {
        let msg = `Request failed (${res.status})`;
        try {
          const j = await res.json();
          if (j?.error) msg = j.error;
        } catch {
          /* ignore */
        }
        throw new Error(msg);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let reply = "";

      const flushLine = (line: string) => {
        const trimmed = line.trim();
        if (!trimmed.startsWith("data:")) return;
        const payloadStr = trimmed.slice(5).trim();
        if (!payloadStr) return;
        if (payloadStr === "[DONE]") return;
        try {
          const parsed = JSON.parse(payloadStr);
          const delta = parsed?.choices?.[0]?.delta?.content;
          if (typeof delta === "string" && delta.length > 0) {
            reply += delta;
            setMessages((prev) => {
              const copy = prev.slice();
              if (copy[assistantIndex]) {
                copy[assistantIndex] = { role: "assistant", content: reply };
              }
              return copy;
            });
          }
        } catch {
          /* ignore non-JSON keepalives */
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let nlIdx;
        while ((nlIdx = buffer.indexOf("\n")) !== -1) {
          const line = buffer.slice(0, nlIdx);
          buffer = buffer.slice(nlIdx + 1);
          flushLine(line);
        }
      }
      if (buffer.length > 0) flushLine(buffer);

      if (!reply) throw new Error("Empty reply");

      await db.from("hermes_messages").insert({
        conversation_id: convId,
        user_id: user?.id,
        role: "assistant",
        content: reply,
      });
      await db
        .from("hermes_conversations")
        .update({ updated_at: new Date().toISOString() })
        .eq("id", convId);

      return reply;
    },
    [user, systemPrompt]
  );


  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    const text = input.trim();
    if (!text || loading || !user) return;

    const userMsg: Msg = { role: "user", content: text };
    const next = [...messages, userMsg];
    const assistantPlaceholder: Msg = { role: "assistant", content: "" };
    const assistantIndex = next.length;
    setMessages([...next, assistantPlaceholder]);
    setInput("");
    setLoading(true);
    setError(null);

    try {
      let convId = conversationId;
      if (!convId) {
        const title = text.slice(0, 60);
        const { data: conv, error: convErr } = await db
          .from("hermes_conversations")
          .insert({ user_id: user.id, title })
          .select("id")
          .single();
        if (convErr) throw convErr;
        convId = conv.id;
        setConversationId(convId);
      }

      await db.from("hermes_messages").insert({
        conversation_id: convId,
        user_id: user.id,
        role: "user",
        content: text,
      });

      await fetchAssistantReply(convId, next, assistantIndex);
      loadConversations();
    } catch (err: any) {
      setMessages((prev) => prev.slice(0, assistantIndex));
      setError(err?.message || "Request failed");
    } finally {
      setLoading(false);
    }
  };

  const handleRetry = async () => {
    if (!user || loading || !messages.length) return;
    setLoading(true);
    setError(null);

    const lastMsg = messages[messages.length - 1];
    const assistantPlaceholder: Msg = { role: "assistant", content: "" };
    const assistantIndex = messages.length;
    setMessages((prev) => [...prev, assistantPlaceholder]);

    try {
      let convId = conversationId;

      if (!convId) {
        const title = lastMsg.content.slice(0, 60);
        const { data: conv, error: convErr } = await db
          .from("hermes_conversations")
          .insert({ user_id: user.id, title })
          .select("id")
          .single();
        if (convErr) throw convErr;
        convId = conv.id;
        setConversationId(convId);
      }

      await db.from("hermes_messages").insert({
        conversation_id: convId,
        user_id: user.id,
        role: "user",
        content: lastMsg.content,
      });

      await fetchAssistantReply(convId, messages, assistantIndex);
      loadConversations();
    } catch (err: any) {
      setMessages((prev) => prev.slice(0, assistantIndex));
      setError(err?.message || "Request failed");
    } finally {
      setLoading(false);
    }
  };


  const sidebar = (
    <div className="flex flex-col h-full bg-muted/20 border-r border-border w-64">
      <div className="p-3 border-b border-border">
        <Button onClick={newConversation} className="w-full" size="sm">
          <Plus className="h-4 w-4 mr-2" /> New chat
        </Button>
      </div>
      <div className="flex-1 overflow-y-auto p-2 space-y-1">
        {conversations.length === 0 && (
          <p className="text-xs text-muted-foreground p-2">No conversations yet.</p>
        )}
        {conversations.map((c) => (
          <button
            key={c.id}
            onClick={() => openConversation(c.id)}
            className={cn(
              "group w-full text-left px-2 py-2 rounded-md text-sm flex items-start gap-2 hover:bg-muted transition-colors",
              conversationId === c.id && "bg-muted"
            )}
          >
            <MessageSquare className="h-3.5 w-3.5 mt-0.5 shrink-0 text-muted-foreground" />
            <div className="flex-1 min-w-0">
              <div className="truncate">{c.title}</div>
              <div className="text-[10px] text-muted-foreground">
                {safeFormat(c.updated_at, "MMM d, h:mm a")}
              </div>
            </div>
            <Trash2
              onClick={(e) => deleteConversation(c.id, e)}
              className="h-3.5 w-3.5 opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-destructive shrink-0"
            />
          </button>
        ))}
      </div>
    </div>
  );

  return (
    <div className="flex h-[calc(100vh-3.5rem)] overflow-hidden">
      {!isMobile && sidebar}

      <div className="flex-1 flex flex-col min-w-0">
        <div className="border-b border-border px-4 md:px-6 py-3 flex items-center gap-2">
          {isMobile && (
            <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
              <SheetTrigger asChild>
                <Button variant="ghost" size="icon" className="h-8 w-8">
                  <Menu className="h-4 w-4" />
                </Button>
              </SheetTrigger>
              <SheetContent side="left" className="p-0 w-72">
                <SheetTitle className="sr-only">Hermes Chats</SheetTitle>
                {sidebar}
              </SheetContent>
            </Sheet>
          )}
          <div className="flex-1">
            <h1 className="text-lg font-semibold">Hermes</h1>
            <p className="text-xs text-muted-foreground">hustling-labs-orchestrator</p>
          </div>
          <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}>
            <DialogTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                onClick={openSettings}
                title="System prompt"
              >
                <Settings className="h-4 w-4" />
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-2xl">
              <DialogHeader>
                <DialogTitle>System prompt</DialogTitle>
                <DialogDescription>
                  Defines Hermes' operating style. Applied to every chat — new and existing.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-2">
                <Textarea
                  value={draftPrompt}
                  onChange={(e) => setDraftPrompt(e.target.value)}
                  placeholder="e.g. You are Hermes, the Hustling Labs orchestrator..."
                  rows={10}
                  maxLength={MAX_SYSTEM_PROMPT_LENGTH}
                  className="font-mono text-xs"
                />
                <div className="flex justify-between text-xs text-muted-foreground">
                  <button
                    type="button"
                    onClick={resetPromptToDefault}
                    className="underline hover:text-foreground"
                  >
                    Reset to default
                  </button>
                  <span>
                    {draftPrompt.length} / {MAX_SYSTEM_PROMPT_LENGTH}
                  </span>
                </div>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setSettingsOpen(false)} disabled={savingPrompt}>
                  Cancel
                </Button>
                <Button onClick={saveSettings} disabled={savingPrompt}>
                  {savingPrompt && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                  Save
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>

        <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 md:px-6 py-4 space-y-3">
          {messages.length === 0 && (
            <div className="text-center text-sm text-muted-foreground mt-12">
              Start a conversation with Hermes.
            </div>
          )}
          {messages.map((m, i) => {
            const isEmptyAssistant = m.role === "assistant" && m.content.length === 0;
            return (
              <div key={i} className={cn("flex", m.role === "user" ? "justify-end" : "justify-start")}>
                <Card
                  className={cn(
                    "max-w-[80%] px-4 py-2.5 text-sm whitespace-pre-wrap rounded-2xl",
                    m.role === "user"
                      ? "bg-primary text-primary-foreground border-primary"
                      : "bg-muted"
                  )}
                >
                  {isEmptyAssistant ? (
                    <span className="inline-flex items-center gap-2 text-muted-foreground">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span className="text-xs">working…</span>
                    </span>
                  ) : (
                    m.content
                  )}
                </Card>
              </div>
            );
          })}

          {error && (
            <div className="flex justify-start">
              <Alert variant="destructive" className="max-w-[80%] rounded-2xl border-destructive/50">
                <AlertCircle className="h-4 w-4" />
                <AlertTitle className="text-sm font-medium">Failed to get a response</AlertTitle>
                <AlertDescription className="text-xs mt-1">
                  {error}
                </AlertDescription>
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-2 text-xs h-7"
                  onClick={handleRetry}
                  disabled={loading}
                >
                  {loading ? (
                    <Loader2 className="h-3 w-3 animate-spin mr-1" />
                  ) : (
                    <RefreshCw className="h-3 w-3 mr-1" />
                  )}
                  Retry
                </Button>
              </Alert>
            </div>
          )}
        </div>

        <form onSubmit={handleSend} className="border-t border-border p-4 flex gap-2">
          <Input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Message Hermes..."
            disabled={loading}
            autoFocus
          />
          <Button type="submit" disabled={!input.trim() || loading} size="icon">
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          </Button>
        </form>
      </div>
    </div>
  );
}
