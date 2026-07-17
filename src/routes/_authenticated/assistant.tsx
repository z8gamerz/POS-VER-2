import { createFileRoute } from "@tanstack/react-router";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai";
import { useEffect, useMemo, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import { Send, RefreshCw, ChevronRight, Loader2, Bot } from "lucide-react";
import { supabase } from "@/integrations/firebase/client";
import { PageHeader } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/assistant")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "AI Assistant — Branch POS Hub" },
      {
        name: "description",
        content: "Ask your store's analyst about sales, stock, credits, and database capacity.",
      },
    ],
  }),
  component: Assistant,
});

const STORAGE_KEY = "assistant-conversation-v1";

const QUICK = [
  "How are today's sales?",
  "What products are low on stock?",
  "Who owes us money?",
  "Show database capacity.",
];

function loadMessages(): UIMessage[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as UIMessage[]) : [];
  } catch {
    return [];
  }
}

function Assistant() {
  const [token, setToken] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const initialMessages = useMemo(loadMessages, []);
  const scrollRef = useRef<HTMLDivElement>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setToken(data.session?.access_token ?? null));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) =>
      setToken(s?.access_token ?? null),
    );
    return () => sub.subscription.unsubscribe();
  }, []);

  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: "/api/assistant",
        headers: () =>
          token ? { Authorization: `Bearer ${token}` } : ({} as Record<string, string>),
      }),
    [token],
  );

  const { messages, sendMessage, status, error, setMessages } = useChat({
    id: "assistant-singleton",
    messages: initialMessages,
    transport,
  });

  useEffect(() => {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(messages));
    }
  }, [messages]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, status]);

  useEffect(() => {
    taRef.current?.focus();
  }, [status]);

  const busy = status === "submitted" || status === "streaming";

  const submit = (text?: string) => {
    const val = (text ?? input).trim();
    if (!val || busy || !token) return;
    sendMessage({ text: val });
    setInput("");
  };

  const reset = () => {
    setMessages([]);
    if (typeof window !== "undefined") window.localStorage.removeItem(STORAGE_KEY);
  };

  return (
    <div className="flex flex-col h-[calc(100vh-3rem)] md:h-[calc(100vh-2rem)]">
      <PageHeader
        title="AI Assistant"
        description="Ask about sales, stock, credits, or database health."
        actions={
          <Button variant="outline" size="sm" onClick={reset} disabled={!messages.length}>
            <RefreshCw className="size-4 mr-1.5" /> New chat
          </Button>
        }
      />

      <div ref={scrollRef} className="flex-1 overflow-y-auto -mx-4 md:-mx-8 px-4 md:px-8">
        {!messages.length ? (
          <div className="h-full flex flex-col items-center justify-center text-center gap-4 py-12">
            <Bot className="size-20 opacity-90 text-primary" />
            <div>
              <div className="text-lg font-semibold">Your store analyst</div>
              <div className="text-sm text-muted-foreground max-w-md mt-1">
                I can pull live numbers from your branches, stock, credits, and database. Ask
                anything.
              </div>
            </div>
            <div className="grid sm:grid-cols-2 gap-2 max-w-xl w-full mt-4">
              {QUICK.map((q) => (
                <button
                  key={q}
                  onClick={() => submit(q)}
                  className="text-left text-sm rounded-lg border bg-card hover:bg-accent transition-colors px-3 py-2 flex items-center justify-between gap-2"
                >
                  <span>{q}</span>
                  <ChevronRight className="size-3.5 text-muted-foreground" />
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="max-w-3xl mx-auto py-6 space-y-6">
            {messages.map((m) => (
              <MessageRow key={m.id} message={m} />
            ))}
            {status === "submitted" && (
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="size-3.5 animate-spin" /> Thinking...
              </div>
            )}
            {error && (
              <div className="text-sm text-destructive">Something went wrong: {error.message}</div>
            )}
          </div>
        )}
      </div>

      <div className="border-t bg-background pt-3 pb-2 -mx-4 md:-mx-8 px-4 md:px-8">
        <div className="max-w-3xl mx-auto flex items-end gap-2">
          <Textarea
            ref={taRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={token ? "Ask about sales, stock, credits..." : "Signing in..."}
            disabled={!token || busy}
            rows={1}
            className="min-h-[44px] max-h-40 resize-none"
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                submit();
              }
            }}
          />
          <Button
            onClick={() => submit()}
            disabled={!input.trim() || busy || !token}
            size="icon"
            className="size-11 shrink-0"
          >
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
          </Button>
        </div>
      </div>
    </div>
  );
}

function MessageRow({ message }: { message: UIMessage }) {
  const isUser = message.role === "user";
  return (
    <div className={cn("flex gap-3", isUser && "justify-end")}>
      {!isUser && (
        <div className="size-7 rounded-md shrink-0 mt-0.5 bg-primary/10 flex items-center justify-center text-primary">
          <Bot className="size-4" />
        </div>
      )}
      <div className={cn("max-w-[85%] space-y-2", isUser && "items-end")}>
        {message.parts.map((part, i) => {
          if (part.type === "text") {
            return isUser ? (
              <div
                key={i}
                className="rounded-2xl rounded-tr-sm bg-primary text-primary-foreground px-4 py-2 text-sm whitespace-pre-wrap"
              >
                {part.text}
              </div>
            ) : (
              <div key={i} className="prose prose-sm dark:prose-invert max-w-none text-foreground">
                <ReactMarkdown>{part.text}</ReactMarkdown>
              </div>
            );
          }
          if (part.type.startsWith("tool-")) {
            const p = part as {
              type: string;
              toolName?: string;
              state?: string;
              input?: unknown;
              output?: unknown;
              errorText?: string;
            };
            const toolName = p.toolName ?? part.type.replace(/^tool-/, "");
            const state = p.state ?? "";
            return (
              <details key={i} className="text-xs rounded-lg border bg-muted/40 overflow-hidden">
                <summary className="cursor-pointer px-3 py-1.5 flex items-center gap-2 hover:bg-muted/70">
                  <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                    tool
                  </span>
                  <span className="font-medium">{toolName}</span>
                  <span className="ml-auto text-muted-foreground">
                    {state === "input-streaming" || state === "input-available"
                      ? "running…"
                      : state === "output-error"
                        ? "error"
                        : "done"}
                  </span>
                </summary>
                <div className="px-3 py-2 border-t bg-background/60 space-y-2">
                  {p.input != null && (
                    <pre className="text-[10px] overflow-x-auto whitespace-pre-wrap break-all">
                      {JSON.stringify(p.input, null, 2)}
                    </pre>
                  )}
                  {p.errorText && <div className="text-destructive">{p.errorText}</div>}
                  {p.output != null && (
                    <pre className="text-[10px] overflow-x-auto whitespace-pre-wrap break-all">
                      {JSON.stringify(p.output, null, 2)}
                    </pre>
                  )}
                </div>
              </details>
            );
          }
          return null;
        })}
      </div>
    </div>
  );
}
