const paths = {
  plus: "M12 5v14M5 12h14",
  file: "M14 3H6v18h12V7zM14 3v4h4",
  download: "M12 4v11m-5-4 5 5 5-5M5 20h14",
  edit: "M4 20h4L19 9l-4-4L4 16z",
  trash: "M4 7h16M9 7V4h6v3m-9 0 1 13h10l1-13",
  copy: "M9 9h11v11H9zM5 15H4V4h11v1",
  redo: "M20 11a8 8 0 1 0-2 6m2-12v6h-6",
  send: "M12 19V5m-7 7 7-7 7 7",
  summary: "M5 6h14M5 12h14M5 18h9",
  quiz: "M9 9a3 3 0 1 1 4 3c-1 .5-1 1-1 2m0 4h.01",
  calendar: "M4 6h16v14H4zM4 10h16M8 3v4m8-4v4",
  chevron: "m9 6 6 6-6 6",
  sun: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5",
  moon: "M20 14A8 8 0 0 1 10 4a8 8 0 1 0 10 10z",
  logout: "M10 4H5v16h5m4-12 4 4-4 4m4-4H9",
};

export function Icon({ name }: { name: keyof typeof paths }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="inline size-4 shrink-0 align-[-3px]" fill="none"
      stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]} /></svg>
  );
}

/** Modal dialog. With `value`, resolves to the typed text; without, to "ok". Cancel resolves to null. */
export function dialog(title: string, action: string, value?: string): Promise<string | null> {
  return new Promise((resolve) => {
    const box = document.createElement("dialog");
    box.className = "modal";
    box.innerHTML = `<form method="dialog"><h2></h2><input class="field" maxlength="200" aria-label="Name">
      <div><button class="chip" value="cancel" formnovalidate>Cancel</button><button class="primary !w-auto" value="ok"></button></div></form>`;
    box.querySelector("h2")!.textContent = title;
    box.querySelector(".primary")!.textContent = action;
    const input = box.querySelector("input")!;
    if (value === undefined) input.remove();
    else { input.value = value; input.required = true; }
    // Enter would press the first button (Cancel), so submit with "ok" instead.
    input.onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); if (input.value.trim()) box.close("ok"); } };
    box.onclose = () => {
      box.remove();
      resolve(box.returnValue === "ok" ? (value === undefined ? "ok" : input.value.trim() || null) : null);
    };
    document.body.append(box);
    box.showModal();
  });
}
