import { useState } from "react";
import { authed } from "./api";

type Source = { document_id: number; document: string; excerpt: string };
type Item = { question: string; options: string[]; answer: number; source: Source };

export function Study({ id, onCite }: { id: number; onCite: (s: Source) => void }) {
  const [items, setItems] = useState<Item[]>([]);
  const [mode, setMode] = useState<"quiz" | "cards">("quiz");
  const [index, setIndex] = useState(0);
  const [picks, setPicks] = useState<Record<number, number>>({});
  const [flipped, setFlipped] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function load(next: "quiz" | "cards", refresh = false) {
    setMode(next);
    go(0);
    if (items.length && !refresh) return;
    setBusy(true);
    setMessage("Writing questions…");
    try {
      const res = await authed(`/documents/${id}/quiz`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ refresh }),
      });
      setItems(await res.json());
      setPicks({});
      setMessage("");
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function go(n: number) {
    setIndex(n);
    setFlipped(false);
  }

  const item = items[index];
  const picked = picks[index];
  const score = items.filter((q, i) => picks[i] === q.answer).length;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <button className="chip" disabled={busy} onClick={() => load("quiz")}>Quiz me</button>
        <button className="chip" disabled={busy} onClick={() => load("cards")}>Flashcards</button>
        {items.length > 0 && <button className="chip" disabled={busy} onClick={() => load(mode, true)}>New questions</button>}
      </div>
      {message && <p role="status" className="text-sm">{message}</p>}
      {item && (
        <div className="space-y-3 rounded-xl border border-[var(--line)] bg-[var(--card)] p-3 text-sm">
          <p className="label">Question {index + 1} of {items.length}
            {mode === "quiz" && ` · Score ${score}`}</p>
          <p className="font-semibold">{item.question}</p>
          {mode === "quiz" ? item.options.map((option, i) => (
            <button key={option} disabled={picked !== undefined} onClick={() => setPicks({ ...picks, [index]: i })}
              className={`block w-full rounded-lg border p-2 text-left !opacity-100 ${picked === undefined ? "border-[var(--line)]"
                : i === item.answer ? "border-green-500 bg-green-500/15"
                : i === picked ? "border-red-500 bg-red-500/15" : "border-[var(--line)]"}`}>
              {option}{picked !== undefined && (i === item.answer ? " ✓" : i === picked ? " ✗" : "")}
            </button>
          )) : (
            <button className="block min-h-24 w-full rounded-lg border border-dashed border-[var(--accent)] p-3"
              onClick={() => setFlipped(!flipped)}>
              {flipped ? item.options[item.answer] : "Click to show the answer"}
            </button>
          )}
          {(mode === "quiz" ? picked !== undefined : flipped) && (
            <button className="chip" onClick={() => onCite(item.source)}>Show in document</button>
          )}
          <div className="flex justify-between">
            <button className="chip" disabled={index === 0} onClick={() => go(index - 1)}>Previous</button>
            <button className="chip" disabled={index === items.length - 1} onClick={() => go(index + 1)}>Next</button>
          </div>
        </div>
      )}
    </div>
  );
}
