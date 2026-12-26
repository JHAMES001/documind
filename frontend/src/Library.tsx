import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { authed, upload } from "./api";
import { Chat } from "./Chat";
import { dialog, Icon } from "./ui";
import { Study } from "./Study";
import { PdfPages } from "./PdfPages";
import { Summary } from "./Summary";

type Doc = {
  id: number; name: string; file_type: string; file_size: number; status: string;
  error_message: string | null; page_count: number | null; uploaded_at: string; last_accessed_at: string | null;
};
type Section = { page_number: number | null; title: string | null; text: string };

const date = (s: string) => new Date(s).toLocaleDateString();
const size = (n: number) => (n < 1048576 ? `${Math.ceil(n / 1024)} KB` : `${(n / 1048576).toFixed(1)} MB`);

export function Library({ account }: { account: ReactNode }) {
  const [slot, setSlot] = useState<HTMLDivElement | null>(null);
  const [docs, setDocs] = useState<Doc[]>([]);
  const [message, setMessage] = useState("");
  const [panel, setPanel] = useState(true);
  const [query, setQuery] = useState("");
  const [type, setType] = useState("");
  const [sort, setSort] = useState("date");
  const [preview, setPreview] = useState<{ doc: Doc; sections: Section[]; mark?: string } | null>(null);

  const fail = (e: Error) => setMessage(e.message);
  const load = useCallback(() => authed("/documents").then((r) => r.json()).then(setDocs, fail), []);
  useEffect(() => { load(); }, [load]);
  const processing = docs.some((d) => d.status === "processing");
  useEffect(() => {
    if (!processing) return;
    const timer = setInterval(load, 2000);
    return () => clearInterval(timer);
  }, [processing, load]);

  async function add(files: File[]) {
    const errors: string[] = [];
    for (const file of files) {
      try {
        await upload(file, (p) => setMessage(`Uploading ${file.name}: ${p}%`));
      } catch (e) {
        errors.push(`${file.name}: ${(e as Error).message}`);
      }
    }
    setMessage(errors.join(" "));
    load();
  }

  async function rename(doc: Doc) {
    const name = await dialog("Rename document", "Save", doc.name);
    if (!name) return;
    await authed(`/documents/${doc.id}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }),
    }).then(load, fail);
  }

  async function remove(doc: Doc) {
    if (!(await dialog(`Delete ${doc.name}?`, "Delete"))) return;
    await authed(`/documents/${doc.id}`, { method: "DELETE" }).then(() => { setPreview(null); load(); }, fail);
  }

  const marked = useRef<HTMLElement>(null);
  useEffect(() => { marked.current?.scrollIntoView({ block: "center", behavior: "smooth" }); }, [preview, panel]);

  function cite(source: { document_id?: number; document: string; excerpt: string }) {
    // Answers saved before this update have no document_id, so match them by name.
    const doc = docs.find((d) => (source.document_id ? d.id === source.document_id : d.name === source.document));
    if (!doc) return setMessage(`${source.document} is no longer in your library.`);
    open(doc, source.excerpt);
  }

  const open = (doc: Doc, mark?: string) =>
    authed(`/documents/${doc.id}/sections`).then((r) => r.json())
      .then((sections) => { setPanel(true); setPreview({ doc, sections, mark }); load(); }, fail);

  const download = (doc: Doc) =>
    authed(`/documents/${doc.id}/file`).then((r) => r.blob()).then((blob) => {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = doc.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }, fail);

  const shown = docs
    .filter((d) => d.name.toLowerCase().includes(query.toLowerCase()) && (!type || d.file_type === type))
    .sort((a, b) => (sort === "name" ? a.name.localeCompare(b.name) : b.uploaded_at.localeCompare(a.uploaded_at)));

  const docked = preview && panel;
  return (
    <div className={`flex flex-col lg:grid lg:h-dvh ${docked ? "lg:grid-cols-[18rem_1fr_26rem]" : "lg:grid-cols-[18rem_1fr]"}`}>
      <aside className="order-3 lg:order-1 flex min-h-0 flex-col gap-3 border-r border-[var(--line)] bg-[var(--side)] p-3">
        <h1 className="text-xl font-bold">Docu<span className="text-[var(--accent)]">Mind</span></h1>
        <div className="flex-1 space-y-3 overflow-y-auto">
          <div ref={setSlot} />
          <p className="label">Library</p>
          <label className="block cursor-pointer rounded-xl border border-dashed border-[var(--accent)] p-3 text-center text-sm"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => { e.preventDefault(); add([...e.dataTransfer.files]); }}>
            <b><Icon name="plus" /> Upload files</b>
            <span className="block text-xs opacity-60">PDF, DOCX, TXT up to 20 MB</span>
            <input type="file" className="sr-only" multiple accept=".pdf,.docx,.txt"
              onChange={(e) => { add([...(e.target.files ?? [])]); e.target.value = ""; }} />
          </label>
          {message && <p role="status" className="text-xs">{message}</p>}
          {docs.length > 0 && (
            <>
              <input className="field text-sm" placeholder="Search documents" aria-label="Search documents" value={query} onChange={(e) => setQuery(e.target.value)} />
              <div className="flex gap-2 text-xs">
                <select className="select" aria-label="File type" value={type} onChange={(e) => setType(e.target.value)}>
                  <option value="">All types</option><option value="pdf">PDF</option><option value="docx">DOCX</option><option value="txt">TXT</option>
                </select>
                <select className="select" aria-label="Sort by" value={sort} onChange={(e) => setSort(e.target.value)}>
                  <option value="date">Newest</option><option value="name">Name</option>
                </select>
              </div>
            </>
          )}
          <ul>
            {shown.map((d) => (
              <li key={d.id} className="row">
                <button className="block w-full truncate text-left text-sm font-semibold" title={d.name}
                  disabled={d.status !== "ready"} onClick={() => open(d)}><Icon name="file" /> {d.name}</button>
                <p className="text-xs opacity-60">
                  {d.file_type.toUpperCase()} · {size(d.file_size)} · {date(d.uploaded_at)}
                  {d.page_count ? ` · ${d.page_count} pages` : ""}{d.status !== "ready" ? ` · ${d.status}` : ""}
                </p>
                {d.error_message && <p className="text-xs">{d.error_message}</p>}
                <div className="flex gap-3">
                  <button className="link" aria-label="Download" title="Download" onClick={() => download(d)}><Icon name="download" /></button>
                  <button className="link" aria-label="Rename" title="Rename" onClick={() => rename(d)}><Icon name="edit" /></button>
                  <button className="link" aria-label="Delete" title="Delete" onClick={() => remove(d)}><Icon name="trash" /></button>
                </div>
              </li>
            ))}
          </ul>
        </div>
        {account}
      </aside>
      <main className="order-1 lg:order-2 flex h-dvh min-h-0 min-w-0 flex-col">
        {preview && (
          <button className="link self-end px-4 pt-3" onClick={() => setPanel(!panel)}>{panel ? "Hide" : "Show"} document panel</button>
        )}
        <Chat docs={docs.filter((d) => d.status === "ready")} slot={slot} onCite={cite}
          onOpen={(id) => { const doc = docs.find((d) => d.id === id); if (doc) open(doc); }} />
      </main>
      {docked && (
        <aside className="order-2 lg:order-3 min-h-0 overflow-y-auto border-l border-[var(--line)] bg-[var(--side)] p-4 space-y-3">
          <div className="flex items-start gap-3">
            <h2 className="mr-auto min-w-0 break-all font-semibold">{preview.doc.name}</h2>
            <button className="chip" onClick={() => setPreview(null)}>Close</button>
          </div>
          <Summary key={preview.doc.id} id={preview.doc.id} name={preview.doc.name} />
          <Study key={`study-${preview.doc.id}`} id={preview.doc.id} onCite={cite} />
          {preview.doc.file_type === "pdf" ? <PdfPages target={preview} /> : (
          <article className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-4 text-sm leading-relaxed">
            {preview.sections.map((x, i) => (
              <div key={i} className="mb-4">
                {x.page_number && <h3 className="label">Page {x.page_number}</h3>}
                <p className="whitespace-pre-wrap break-words">
                  {i !== preview.sections.findIndex((s) => preview.mark && s.text.includes(preview.mark)) ? x.text : (
                    <>
                      {x.text.slice(0, x.text.indexOf(preview.mark!))}
                      <mark ref={marked} className="rounded bg-yellow-300/40 text-inherit">{preview.mark}</mark>
                      {x.text.slice(x.text.indexOf(preview.mark!) + preview.mark!.length)}
                    </>
                  )}
                </p>
              </div>
            ))}
          </article>
          )}
        </aside>
      )}
    </div>
  );
}
