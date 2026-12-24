import { useCallback, useEffect, useState } from "react";
import { authed, upload } from "./api";
import { Chat } from "./Chat";
import { Summary } from "./Summary";

type Doc = {
  id: number; name: string; file_type: string; file_size: number; status: string;
  error_message: string | null; page_count: number | null; uploaded_at: string; last_accessed_at: string | null;
};
type Section = { page_number: number | null; title: string | null; text: string };

const date = (s: string) => new Date(s).toLocaleDateString();
const size = (n: number) => (n < 1048576 ? `${Math.ceil(n / 1024)} KB` : `${(n / 1048576).toFixed(1)} MB`);

export function Library() {
  const [docs, setDocs] = useState<Doc[]>([]);
  const [message, setMessage] = useState("");
  const [panel, setPanel] = useState(true);
  const [query, setQuery] = useState("");
  const [type, setType] = useState("");
  const [sort, setSort] = useState("date");
  const [preview, setPreview] = useState<{ doc: Doc; sections: Section[] } | null>(null);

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
    const name = prompt("New name", doc.name)?.trim();
    if (!name) return;
    await authed(`/documents/${doc.id}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }),
    }).then(load, fail);
  }

  async function remove(doc: Doc) {
    if (!confirm(`Delete ${doc.name}?`)) return;
    await authed(`/documents/${doc.id}`, { method: "DELETE" }).then(() => { setPreview(null); load(); }, fail);
  }

  const open = (doc: Doc) =>
    authed(`/documents/${doc.id}/sections`).then((r) => r.json())
      .then((sections) => { setPanel(true); setPreview({ doc, sections }); load(); }, fail);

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

  return (
    <div className={`grid gap-6 items-start ${panel ? "lg:grid-cols-[18rem_1fr_22rem]" : "lg:grid-cols-[18rem_1fr]"}`}>
    <aside className="order-2 lg:order-1 space-y-4 min-w-0">
      <h2 className="text-xl font-semibold">Library</h2>
      <label
        className="block rounded-md border-2 border-dashed border-gray-400 p-8 text-center"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => { e.preventDefault(); add([...e.dataTransfer.files]); }}
      >
        <span className="block mb-3">Drop PDF, DOCX or TXT files here (20 MB each), or choose them.</span>
        <input type="file" multiple accept=".pdf,.docx,.txt"
          onChange={(e) => { add([...(e.target.files ?? [])]); e.target.value = ""; }} />
      </label>
      <p role="status">{message}</p>
      <div className="flex flex-wrap gap-2">
        <input className="field flex-1" placeholder="Search documents" aria-label="Search documents" value={query} onChange={(e) => setQuery(e.target.value)} />
        <select className="border rounded-md p-2" aria-label="File type" value={type} onChange={(e) => setType(e.target.value)}>
          <option value="">All types</option><option value="pdf">PDF</option><option value="docx">DOCX</option><option value="txt">TXT</option>
        </select>
        <select className="border rounded-md p-2" aria-label="Sort by" value={sort} onChange={(e) => setSort(e.target.value)}>
          <option value="date">Newest first</option><option value="name">Name</option>
        </select>
      </div>
      {shown.length === 0 && <p>{docs.length ? "No documents match." : "Upload a document to get started."}</p>}
      <ul className="divide-y divide-gray-400/40">
        {shown.map((d) => (
          <li key={d.id} className="py-3">
            <p className="font-semibold break-all">{d.name}</p>
            <p className="text-sm opacity-70">
              {d.file_type.toUpperCase()}, {size(d.file_size)}, uploaded {date(d.uploaded_at)}
              {d.page_count ? `, ${d.page_count} pages` : ""}
              {d.last_accessed_at ? `, opened ${date(d.last_accessed_at)}` : ""}. Status: {d.status}
            </p>
            {d.error_message && <p className="text-sm">{d.error_message}</p>}
            <div className="flex gap-4">
              {d.status === "ready" && <button className="link" onClick={() => open(d)}>Preview</button>}
              <button className="link" onClick={() => download(d)}>Download</button>
              <button className="link" onClick={() => rename(d)}>Rename</button>
              <button className="link" onClick={() => remove(d)}>Delete</button>
            </div>
          </li>
        ))}
      </ul>
    </aside>
    <div className="order-1 lg:order-2 min-w-0">
      <button className="link float-right" onClick={() => setPanel(!panel)}>{panel ? "Hide" : "Show"} document panel</button>
      <Chat docs={docs.filter((d) => d.status === "ready")} />
    </div>
    <aside className={`order-3 space-y-4 min-w-0 ${panel ? "" : "hidden"}`}>
      <h2 className="text-xl font-semibold">Document</h2>
      {!preview && <p>Choose Preview on a document to read and summarize it.</p>}
      {preview && <Summary key={preview.doc.id} id={preview.doc.id} name={preview.doc.name} />}
      {preview && (
        <article className="max-h-96 overflow-auto rounded-md border border-gray-400 p-4">
          <button className="link float-right" onClick={() => setPreview(null)}>Close preview</button>
          <h2 className="font-semibold break-all">{preview.doc.name}</h2>
          {preview.sections.map((s, i) => (
            <div key={i} className="mt-4">
              {s.page_number && <h3 className="font-semibold">Page {s.page_number}</h3>}
              <p className="whitespace-pre-wrap break-words">{s.text}</p>
            </div>
          ))}
        </article>
      )}
    </aside>
    </div>
  );
}
