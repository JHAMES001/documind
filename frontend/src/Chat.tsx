import { useCallback, useEffect, useState, type FormEvent } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { authed } from "./api";

type Source = { number: number; document: string; page: number | null; section: string | null; excerpt: string };
type Message = { role: "user" | "assistant"; content: string; sources?: Source[] };
type Conversation = { id: number; title: string; document_ids: number[]; updated_at: string };

const json = (method: string, body: unknown): RequestInit =>
  ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

export function Chat({ docs }: { docs: { id: number; name: string }[] }) {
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
    }
  }

  return (
    <section className="space-y-3 border-t border-gray-400/40 pt-4">
      <h2 className="text-xl font-semibold">Ask your documents</h2>
      <details>
        <summary>Conversation history ({history.length})</summary>
        <input className="field my-2" aria-label="Search conversations" placeholder="Search conversations"
          value={search} onChange={(e) => setSearch(e.target.value)} />
        <ul className="max-h-60 overflow-auto">
          {history.map((c) => (
            <li key={c.id} className="flex gap-3 py-1">
              <button className="flex-1 text-left break-all" disabled={busy} onClick={() => open(c.id)}>{c.title}</button>
              <button className="link" disabled={busy} onClick={() => rename(c)}>Rename</button>
              <button className="link" disabled={busy} onClick={() => remove(c)}>Delete</button>
            </li>
          ))}
        </ul>
      </details>
      <button className="link" disabled={busy} onClick={start}>New conversation</button>
      {docs.map((d) => (
        <label key={d.id} className="block break-all">
          <input type="checkbox" className="mr-2" checked={ids.includes(d.id)}
            onChange={(e) => setPicked(e.target.checked ? [...ids, d.id] : ids.filter((i) => i !== d.id))} />
          {d.name}
        </label>
      ))}
      {messages.map((m, i) => (
        <div key={i} className={m.role === "user" ? "text-right font-semibold" : "rounded-md border border-gray-400/50 p-3"}>
          <Markdown remarkPlugins={[remarkGfm]}>{m.content}</Markdown>
          {m.role === "assistant" && (
            <button className="link mt-2" onClick={() => navigator.clipboard.writeText(m.content)}>Copy answer</button>
          )}
          {m.sources?.map((s) => (
            <details key={s.number} className="mt-2 text-sm">
              <summary>[{s.number}] {s.document}{s.page ? `, page ${s.page}` : s.section ? `, ${s.section}` : ""}</summary>
              <p className="whitespace-pre-wrap opacity-70">{s.excerpt}</p>
            </details>
          ))}
        </div>
      ))}
      {!messages.length && (
        <div className="space-y-1">
          <p>{docs.length ? "Tick a document, then ask. For example:" : "Upload a document to get started."}</p>
          {docs.length > 0 && ["What are the main objectives?", "List the important dates.", "What conclusions are stated?"]
            .map((q) => <button key={q} className="link block" onClick={() => setQuestion(q)}>{q}</button>)}
        </div>
      )}
      <p role="status">{busy ? "Searching your documents…" : error}</p>
      <form onSubmit={ask} className="flex gap-2">
        <input className="field" aria-label="Question" placeholder="Ask a question" value={question}
          minLength={2} maxLength={1000} required onChange={(e) => setQuestion(e.target.value)} />
        <button className="primary !w-auto px-5" disabled={busy || ids.length === 0}>Ask</button>
      </form>
    </section>
  );
}
