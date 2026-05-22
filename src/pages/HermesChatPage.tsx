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
  Wrench,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Sheet, SheetContent, SheetTrigger, SheetTitle } from "@/components/ui/sheet";
import { useIsMobile } from "@/hooks/use-mobile";
import { safeFormat } from "@/lib/date-utils";
import { toast } from "sonner";
import { z } from "zod";

const MAX_INPUT_LENGTH = 8000;
const MAX_SYSTEM_PROMPT_LENGTH = 4000;

const DEFAULT_SYSTEM_PROMPT =
  "You are Hermes, the Hustling Labs orchestrator. Be concise, direct, and action-oriented. Use plain text unless markdown clearly helps. Ask a clarifying question only when truly blocked.";

const RequestBodySchema = z.object({
  input: z.string().min(1).max(MAX_INPUT_LENGTH),
  conversation: z.string().min(1),
});

type ToolCall = {
  call_id: string;
  name: string;
  argsRaw: string;
  argsParsed: any | null;
  status: "running" | "done";
  outputRaw: string | null;
  outputParsed: any | null;
  exitCode: number | null;
};

type Msg =
  | { role: "user"; content: string }
  | { role: "assistant"; content: string; tools: ToolCall[] };

type Conversation = { id: string; title: string; updated_at: string };

const db = supabase as any;

const newHermesConvId = () => crypto.randomUUID();

export default function HermesChatPage() {
  const { user } = useAuth();
  const isMobile = useIsMobile();
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [hermesConvId, setHermesConvId] = useState<string>(() => newHermesConvId());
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
    setHermesConvId(newHermesConvId());
    setError(null);
    setSheetOpen(false);
    const { data } = await db
      .from("hermes_messages")
      .select("role, content")
      .eq("conversation_id", id)
      .order("created_at", { ascending: true });
    const hydrated: Msg[] = ((data as any[]) || []).map((m) =>
      m.role === "assistant"
        ? { role: "assistant", content: m.content, tools: [] }
        : { role: "user", content: m.content }
    );
    setMessages(hydrated);
  };

  const newConversation = () => {
    setConversationId(null);
    setHermesConvId(newHermesConvId());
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

  // Update an assistant message at index using updater (no-op if not assistant)
  const updateAssistant = (idx: number, fn: (m: Extract<Msg, { role: "assistant" }>) => Extract<Msg, { role: "assistant" }>) => {
    setMessages((prev) => {
      const copy = prev.slice();
      const cur = copy[idx];
      if (cur && cur.role === "assistant") copy[idx] = fn(cur);
      return copy;
    });
  };

  const fetchAssistantReply = useCallback(
    async (convId: string, inputText: string, assistantIndex: number) => {
      const sysPrompt = systemPrompt.trim();
      // Responses API takes a single input string. Prepend system prompt inline
      // so it always applies (server context handles multi-turn).
      const finalInput = sysPrompt ? `${sysPrompt}\n\n${inputText}` : inputText;

      const parseResult = RequestBodySchema.safeParse({
        input: finalInput,
        conversation: hermesConvId,
      });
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

      const handleEvent = (evt: any) => {
        const type = evt?.type;
        if (!type) return;
        if (type === "response.created") {
          // debug only
          return;
        }
        if (type === "response.output_item.added" && evt?.item?.type === "function_call") {
          const item = evt.item;
          let argsParsed: any = null;
          try {
            argsParsed = item.arguments ? JSON.parse(item.arguments) : null;
          } catch {
            argsParsed = null;
          }
          const tc: ToolCall = {
            call_id: item.call_id,
            name: item.name || "tool",
            argsRaw: item.arguments || "",
            argsParsed,
            status: "running",
            outputRaw: null,
            outputParsed: null,
            exitCode: null,
          };
          updateAssistant(assistantIndex, (m) => ({ ...m, tools: [...m.tools, tc] }));
          return;
        }
        if (type === "response.output_item.done" && evt?.item?.type === "function_call_output") {
          const item = evt.item;
          const rawText: string | null =
            (Array.isArray(item.output) && item.output[0]?.text) || null;
          let parsed: any = null;
          let exitCode: number | null = null;
          if (rawText) {
            try {
              parsed = JSON.parse(rawText);
              if (parsed && typeof parsed.exit_code === "number") exitCode = parsed.exit_code;
            } catch {
              parsed = null;
            }
          }
          updateAssistant(assistantIndex, (m) => ({
            ...m,
            tools: m.tools.map((t) =>
              t.call_id === item.call_id
                ? {
                    ...t,
                    status: "done",
                    outputRaw: rawText,
                    outputParsed: parsed,
                    exitCode,
                  }
                : t
            ),
          }));
          return;
        }
        if (type === "response.output_text.delta") {
          const delta = evt?.delta;
          if (typeof delta === "string" && delta.length > 0) {
            reply += delta;
            updateAssistant(assistantIndex, (m) => ({ ...m, content: reply }));
          }
          return;
        }
        if (type === "response.completed") {
          return;
        }
        // ignore everything else
      };

      const flushLine = (line: string) => {
        const trimmed = line.trim();
        if (!trimmed.startsWith("data:")) return;
        const payloadStr = trimmed.slice(5).trim();
        if (!payloadStr) return;
        if (payloadStr === "[DONE]") return;
        try {
          const parsed = JSON.parse(payloadStr);
          handleEvent(parsed);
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

      // Persist final text reply (tools intentionally not persisted)
      if (reply) {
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
      }

      return reply;
    },
    [user, systemPrompt, hermesConvId]
  );

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    const text = input.trim();
    if (!text || loading || !user) return;

    const userMsg: Msg = { role: "user", content: text };
    const assistantPlaceholder: Msg = { role: "assistant", content: "", tools: [] };
    const assistantIndex = messages.length + 1;
    setMessages((prev) => [...prev, userMsg, assistantPlaceholder]);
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

      await fetchAssistantReply(convId, text, assistantIndex);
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
    // Find the last user message
    const lastUser = [...messages].reverse().find((m) => m.role === "user");
    if (!lastUser) return;
    const text = lastUser.content;
    setLoading(true);
    setError(null);

    const assistantPlaceholder: Msg = { role: "assistant", content: "", tools: [] };
    const assistantIndex = messages.length;
    setMessages((prev) => [...prev, assistantPlaceholder]);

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

      await fetchAssistantReply(convId, text, assistantIndex);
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
            if (m.role === "user") {
              return (
                <div key={i} className="flex justify-end">
                  <Card className="max-w-[80%] px-4 py-2.5 text-sm whitespace-pre-wrap rounded-2xl bg-primary text-primary-foreground border-primary">
                    {m.content}
                  </Card>
                </div>
              );
            }
            const isEmpty = m.content.length === 0 && m.tools.length === 0;
            return (
              <div key={i} className="flex justify-start">
                <div className="max-w-[80%] w-full space-y-2">
                  {m.tools.map((t) => (
                    <ToolCard key={t.call_id} tool={t} />
                  ))}
                  {isEmpty ? (
                    <Card className="px-4 py-2.5 text-sm rounded-2xl bg-muted inline-flex items-center gap-2 text-muted-foreground">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span className="text-xs">working…</span>
                    </Card>
                  ) : m.content.length > 0 ? (
                    <Card className="px-4 py-2.5 text-sm whitespace-pre-wrap rounded-2xl bg-muted">
                      {m.content}
                    </Card>
                  ) : null}
                </div>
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

function ToolCard({ tool }: { tool: ToolCall }) {
  const [open, setOpen] = useState(false);

  // Prefer a friendly arg summary (e.g. terminal command), fall back to JSON
  const argSummary = (() => {
    const a = tool.argsParsed;
    if (a && typeof a === "object") {
      if (typeof a.command === "string") return a.command;
      if (typeof a.query === "string") return a.query;
      if (typeof a.path === "string") return a.path;
      try {
        return JSON.stringify(a);
      } catch {
        return tool.argsRaw;
      }
    }
    return tool.argsRaw || "";
  })();

  const outputText = (() => {
    const o = tool.outputParsed;
    if (o && typeof o === "object" && typeof o.output === "string") return o.output;
    if (tool.outputRaw) return tool.outputRaw;
    return "";
  })();

  const truncated =
    outputText.length > 1200 ? outputText.slice(0, 1200) + "\n…(truncated)" : outputText;

  return (
    <Card className="rounded-xl border-border bg-muted/40 text-xs overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center gap-2 px-3 py-2 text-left hover:bg-muted/60 transition-colors"
      >
        {tool.status === "running" ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground shrink-0" />
        ) : tool.exitCode === 0 || tool.exitCode === null ? (
          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
        ) : (
          <AlertCircle className="h-3.5 w-3.5 text-destructive shrink-0" />
        )}
        <Wrench className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
        <span className="font-mono font-medium shrink-0">{tool.name}</span>
        {argSummary && (
          <span className="font-mono text-muted-foreground truncate flex-1 min-w-0">
            {argSummary}
          </span>
        )}
        {tool.status === "done" && tool.exitCode !== null && (
          <span
            className={cn(
              "font-mono text-[10px] px-1.5 py-0.5 rounded shrink-0",
              tool.exitCode === 0
                ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                : "bg-destructive/10 text-destructive"
            )}
          >
            exit {tool.exitCode}
          </span>
        )}
        {tool.status === "done" &&
          (open ? (
            <ChevronDown className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
          ))}
      </button>
      {open && tool.status === "done" && (
        <div className="border-t border-border bg-background/40 px-3 py-2 space-y-2">
          {tool.argsRaw && (
            <div>
              <div className="text-[10px] uppercase tracking-wide text-muted-foreground mb-1">
                Arguments
              </div>
              <pre className="font-mono text-[11px] whitespace-pre-wrap break-all">
                {tool.argsParsed ? JSON.stringify(tool.argsParsed, null, 2) : tool.argsRaw}
              </pre>
            </div>
          )}
          <div>
            <div className="text-[10px] uppercase tracking-wide text-muted-foreground mb-1">
              Output
            </div>
            <pre className="font-mono text-[11px] whitespace-pre-wrap break-all max-h-80 overflow-y-auto">
              {truncated || "(no output)"}
            </pre>
          </div>
        </div>
      )}
    </Card>
  );
}
