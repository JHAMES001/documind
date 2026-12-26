export type User = { id: number; name: string; email: string; role: string };
export type Session = { access_token: string; user: User };

export async function api<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(typeof data?.detail === "string" ? data.detail : "Something went wrong. Check your details and try again.");
  }
  if (data?.access_token) token = data.access_token;
  return data as T;
}

// Shared promise so React StrictMode cannot rotate the same token twice.
let pending: Promise<Session> | null = null;
export const restore = () => (pending ??= api<Session>("/auth/refresh"));

let token = "";
let refreshing: Promise<unknown> | null = null;

export async function authed(path: string, init: RequestInit = {}, retry = true): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${token}`);
  const res = await fetch(`/api${path}`, { ...init, headers });
  if (res.status === 401 && retry) {
    refreshing ??= api("/auth/refresh").finally(() => (refreshing = null));
    await refreshing;
    return authed(path, init, false);
  }
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    throw new Error(typeof data?.detail === "string" ? data.detail : "Something went wrong. Try again.");
  }
  return res;
}

export function upload(file: File, onProgress: (percent: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/documents");
    xhr.setRequestHeader("Authorization", `Bearer ${token}`);
    xhr.upload.onprogress = (e) => onProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onerror = () => reject(new Error("Upload interrupted. Try again."));
    xhr.onload = () => {
      if (xhr.status === 201) return resolve();
      let detail = "Upload failed. Try again.";
      try { detail = JSON.parse(xhr.responseText).detail ?? detail; } catch { /* not JSON */ }
      reject(new Error(detail));
    };
    const body = new FormData();
    body.append("file", file);
    xhr.send(body);
  });
}

export async function stream<T>(path: string, body: unknown, onText: (soFar: string) => void): Promise<T> {
  const res = await authed(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "", text = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) throw new Error("The answer was cut off. Try again.");
    buffer += value;
    const lines = buffer.split("\n");
    buffer = lines.pop()!;
    for (const line of lines) {
      const event = JSON.parse(line);
      if (event.error) throw new Error(event.error);
      if (event.done) return event.done as T;
      onText((text += event.delta));
    }
  }
}
