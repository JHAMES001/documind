import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { authed } from "./api";

type Source = { number: number; document_id?: number; document: string; page: number | null; section: string | null; excerpt: string };
type Message = { role: "user" | "assistant"; content: string; sources?: Source[] };
type Conversation = { id: number; title: string; document_ids: number[]; updated_at: string };

const json = (method: string, body: unknown): RequestInit =>
  ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

export function Chat({ docs, slot, onCite }: {
  docs: { id: number; name: string }[]; slot: HTMLElement | null; onCite: (s: Source) => void;
}) {
  const [pending, setPending] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const [picked, setPicked] = useState<number[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [history, setHistory] = useState<Conversation[]>([]);
  const [current, setCurrent] = useState<number | null>(null);
  const [search, setSearch] = useState("");
  const [question, setQuestion] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const ids = picked.filter((id) => docs.some((d) => d.id === id));

  const fail = (e: Error) => setError(e.message);
  const load = useCallback(
    () => authed(`/conversations?q=${encodeURIComponent(search)}`).then((r) => r.json()).then(setHistory, fail),
    [search],
  );
  useEffect(() => { load(); }, [load]);

  function start() {
    setCurrent(null);
    setMessages([]);
    setPicked([]);
    setError("");
  }

  const open = (id: number) =>
    authed(`/conversations/${id}`).then((r) => r.json()).then((c) => {
      setCurrent(c.id);
      setMessages(c.messages);
      setPicked(c.document_ids);
      setError("");
    }, fail);

  async function rename(c: Conversation) {
    const title = prompt("New title", c.title)?.trim();
    if (title) await authed(`/conversations/${c.id}`, json("PATCH", { title })).then(load, fail);
  }

  async function remove(c: Conversation) {
    if (!confirm(`Delete "${c.title}"?`)) return;
    await authed(`/conversations/${c.id}`, { method: "DELETE" }).then(() => {
      if (current === c.id) start();
      load();
    }, fail);
  }

  async function ask(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setPending(question);
    setError("");
    try {
      const res = await authed("/ask", json("POST", { question, document_ids: ids, conversation_id: current }));
      const data = await res.json();
      setCurrent(data.conversation_id);
      setMessages((m) => [...m, { role: "user", content: question },
        { role: "assistant", content: data.answer, sources: data.sources }]);
      setQuestion("");
      load();
    } catch (err) {
      fail(err as Error);
    } finally {
      setBusy(false);
      setPending("");
    }
  }

  useEffect(() => { end.current?.scrollIntoView({ block: "nearest" }); }, [messages, pending]);
  const bubble = "ml-auto w-fit max-w-[85%] rounded-2xl bg-[var(--accent)]/20 px-4 py-2";

  return (
    <>
      {slot && createPortal(
        <div className="space-y-2">
          <button className="primary" disabled={busy} onClick={start}>+ New conversation</button>
          <p className="label">History</p>
          <input className="field text-sm" aria-label="Search conversations" placeholder="Search conversations"
            value={search} onChange={(e) => setSearch(e.target.value)} />
          <ul className="max-h-48 overflow-y-auto">
            {history.map((c) => (
              <li key={c.id} className={`row group flex items-center gap-2 ${current === c.id ? "bg-[var(--card)]" : ""}`}>
                <button className="min-w-0 flex-1 truncate text-left text-sm" title={c.title} disabled={busy} onClick={() => open(c.id)}>{c.title}</button>
                <button className="link" disabled={busy} onClick={() => rename(c)}>Rename</button>
                <button className="link" disabled={busy} onClick={() => remove(c)}>Delete</button>
              </li>
            ))}
          </ul>
        </div>, slot)}
      <div className="flex-1 overflow-y-auto px-4">
        <div className="mx-auto max-w-3xl space-y-4 py-6">
          {!messages.length && !pending && (
            <div className="space-y-3 pt-[18vh] text-center">
              <h2 className="text-3xl font-semibold">Your documents, understood.</h2>
              <p className="opacity-60">{docs.length ? "Select a document below, then ask a question." : "Upload a document to get started."}</p>
              <div className="flex flex-wrap justify-center gap-2">
                {docs.length > 0 && ["What are the main objectives?", "List the important dates.", "What conclusions are stated?"]
                  .map((q) => <button key={q} className="chip" onClick={() => setQuestion(q)}>{q}</button>)}
              </div>
            </div>
          )}
          {messages.map((m, i) => m.role === "user" ? <p key={i} className={bubble}>{m.content}</p> : (
            <div key={i} className="prose-md rounded-2xl border border-[var(--line)] bg-[var(--card)] p-4">
              <Markdown remarkPlugins={[remarkGfm]} components={{
                a: ({ href, children }) => {
                  const source = m.sources?.find((s) => href === `#cite-${s.number}`);
                  return source ? (
                    <button className="mx-0.5 font-semibold text-[var(--accent)]" title="Show in document"
                      onClick={() => onCite(source)}>{children}</button>
                  ) : <a href={href} target="_blank" rel="noreferrer">{children}</a>;
                },
              }}>{m.content.replace(/\[(\d+)\]/g, "[\\[$1\\]](#cite-$1)")}</Markdown>
              {m.sources?.map((s) => (
                <details key={s.number} className="mb-1 text-sm">
                  <summary>[{s.number}] {s.document}{s.page ? `, page ${s.page}` : s.section ? `, ${s.section}` : ""}</summary>
                  <p className="whitespace-pre-wrap opacity-70">{s.excerpt}</p>
                  <button className="chip mt-1" onClick={() => onCite(s)}>Show in document</button>
                </details>
              ))}
              <button className="link" onClick={() => navigator.clipboard.writeText(m.content)}>Copy answer</button>
            </div>
          ))}
          {pending && <><p className={bubble}>{pending}</p><p role="status" className="animate-pulse text-sm">Searching your documents…</p></>}
          <div ref={end} />
        </div>
      </div>
      <form onSubmit={ask} className="mx-auto w-full max-w-3xl space-y-2 px-4 pb-4">
        {error && <p role="alert" className="text-sm">{error}</p>}
        <div className="flex max-h-24 flex-wrap gap-2 overflow-y-auto">
          {docs.map((d) => (
            <button type="button" key={d.id} aria-pressed={ids.includes(d.id)}
              className={`chip max-w-full truncate ${ids.includes(d.id) ? "!border-[var(--accent)] !bg-[var(--accent)]/20" : ""}`}
              onClick={() => setPicked(ids.includes(d.id) ? ids.filter((i) => i !== d.id) : [...ids, d.id])}>
              {ids.includes(d.id) ? "✓ " : "+ "}{d.name}
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <input className="field" aria-label="Question" placeholder={ids.length ? "Ask a question" : "Select a document first"}
            value={question} minLength={2} maxLength={1000} required onChange={(e) => setQuestion(e.target.value)} />
          <button className="primary !w-auto" disabled={busy || ids.length === 0}>Ask</button>
        </div>
      </form>
    </>
  );
}
