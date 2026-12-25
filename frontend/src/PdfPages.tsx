import { useEffect, useRef, useState } from "react";
import { authed } from "./api";

type Target = { doc: { id: number; page_count: number | null }; sections: { page_number: number | null; text: string }[]; mark?: string };

export function PdfPages({ target }: { target: Target }) {
  const { doc, mark } = target;
  const cited = (mark && target.sections.find((s) => s.text.includes(mark))?.page_number) || 1;
  const [view, setView] = useState({ target, page: cited });
  const page = view.target === target ? view.page : cited;
  const [src, setSrc] = useState("");
  const [error, setError] = useState("");
  const [large, setLarge] = useState(false);
  const top = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let stale = false;
    let url = "";
    setSrc("");
    setError("");
    authed(`/documents/${doc.id}/pages/${page}`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mark: mark ?? "" }),
    }).then((r) => r.blob()).then((blob) => {
      if (!stale) setSrc((url = URL.createObjectURL(blob)));
    }).catch((e: Error) => { if (!stale) setError(e.message); });
    return () => { stale = true; URL.revokeObjectURL(url); };
  }, [target, page]);

  const go = (n: number) => setView({ target, page: n });

  return (
    <div ref={top} className="space-y-2">
      <div className="flex items-center justify-between text-sm">
        <button className="chip" disabled={page <= 1} onClick={() => go(page - 1)}>Previous</button>
        <span>Page {page} of {doc.page_count}</span>
        <button className="chip" disabled={page >= (doc.page_count ?? 1)} onClick={() => go(page + 1)}>Next</button>
      </div>
      <p role="status" className="text-sm">{error || (src ? "" : "Loading page…")}</p>
      {src && (
        <div className={large ? "fixed inset-0 z-20 overflow-auto bg-black/85 p-6" : ""}>
          <img src={src} alt={`Page ${page}`} title={large ? "Click to close" : "Click to enlarge"}
            className={`w-full rounded-lg bg-white ${large ? "mx-auto max-w-4xl cursor-zoom-out" : "cursor-zoom-in"}`}
            onClick={() => setLarge(!large)}
            onLoad={() => mark && top.current?.scrollIntoView({ block: "start" })} />
        </div>
      )}
    </div>
  );
}
