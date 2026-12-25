import { useState } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { authed } from "./api";

const kinds = [["quick", "Quick summary"], ["detailed", "Detailed"], ["sections", "By section"], ["key", "Key information"]];

export function Summary({ id, name }: { id: number; name: string }) {
  const [content, setContent] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function load(kind: string) {
    setBusy(true);
    setContent("");
    setMessage("Summarizing. Long documents can take a few minutes on the free plan…");
    try {
      const res = await authed(`/documents/${id}/summary`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind }),
      });
      setContent((await res.json()).content);
      setMessage("");
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function save() {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([content], { type: "text/markdown" }));
    a.download = `${name} summary.md`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {kinds.map(([kind, label]) => (
          <button key={kind} className="chip" disabled={busy} onClick={() => load(kind)}>{label}</button>
        ))}
      </div>
      <p role="status">{message}</p>
      {content && (
        <div className="prose-md rounded-xl border border-[var(--line)] bg-[var(--card)] p-3 text-sm">
          <Markdown remarkPlugins={[remarkGfm]}>{content}</Markdown>
          <button className="link mr-4" onClick={() => navigator.clipboard.writeText(content).then(() => setMessage("Copied."))}>Copy</button>
          <button className="link" onClick={save}>Export</button>
        </div>
      )}
    </div>
  );
}
