import { useState, useRef, useEffect, FormEvent } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Loader2, Send } from "lucide-react";
import { cn } from "@/lib/utils";

type Msg = { role: "user" | "assistant"; content: string };

export default function HermesChatPage() {
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, loading]);

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    const text = input.trim();
    if (!text || loading) return;

    const next: Msg[] = [...messages, { role: "user", content: text }];
    setMessages(next);
    setInput("");
    setLoading(true);
    setError(null);

    try {
      const { data, error } = await supabase.functions.invoke("hermes-proxy", {
        body: { messages: next },
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      if (typeof data?.reply !== "string") throw new Error("Invalid response");
      setMessages((prev) => [...prev, { role: "assistant", content: data.reply }]);
    } catch (err: any) {
      setError(err?.message || "Request failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-col h-[calc(100vh-3.5rem)]">
      <div className="border-b border-border px-4 md:px-6 py-3">
        <h1 className="text-lg font-semibold">Hermes</h1>
        <p className="text-xs text-muted-foreground">hustling-labs-orchestrator</p>
      </div>

      <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 md:px-6 py-4 space-y-3">
        {messages.length === 0 && (
          <div className="text-center text-sm text-muted-foreground mt-12">
            Start a conversation with Hermes.
          </div>
        )}
        {messages.map((m, i) => (
          <div
            key={i}
            className={cn("flex", m.role === "user" ? "justify-end" : "justify-start")}
          >
            <Card
              className={cn(
                "max-w-[80%] px-4 py-2.5 text-sm whitespace-pre-wrap rounded-2xl",
                m.role === "user"
                  ? "bg-primary text-primary-foreground border-primary"
                  : "bg-muted"
              )}
            >
              {m.content}
            </Card>
          </div>
        ))}
        {loading && (
          <div className="flex justify-start">
            <Card className="px-4 py-2.5 bg-muted rounded-2xl">
              <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
            </Card>
          </div>
        )}
        {error && (
          <div className="text-xs text-destructive text-center">{error}</div>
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
  );
}
