import { StrictMode, useEffect, useState, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import { api, authed, restore, type Session, type User } from "./api";
import { Library } from "./Library";
import "./index.css";

type Mode = "login" | "register" | "forgot" | "reset";
const titles: Record<Mode, string> = {
  login: "Sign in", register: "Create account", forgot: "Create reset link", reset: "Set new password",
};
const resetToken = new URLSearchParams(location.search).get("reset");

function AuthForm({ onSignIn }: { onSignIn: (u: User) => void }) {
  const [mode, setMode] = useState<Mode>(resetToken ? "reset" : "login");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget));
    setBusy(true);
    setMessage("");
    try {
      if (mode === "forgot") {
        setMessage((await api<{ message: string }>("/auth/forgot-password", f)).message);
      } else if (mode === "reset") {
        await api("/auth/reset-password", { ...f, token: resetToken });
        history.replaceState(null, "", "/");
        setMode("login");
        setMessage("Password changed. Sign in with the new one.");
      } else {
        onSignIn((await api<Session>(`/auth/${mode}`, f)).user);
      }
    } catch (err) {
      setMessage((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const go = (m: Mode) => () => { setMode(m); setMessage(""); };

  return (
    <form onSubmit={submit} className="space-y-4">
      {mode === "register" && <label className="block">Name<input className="field" name="name" required maxLength={100} /></label>}
      {mode !== "reset" && <label className="block">Email<input className="field" name="email" type="email" required /></label>}
      {mode !== "forgot" && <label className="block">Password<input className="field" name="password" type="password" required minLength={8} maxLength={128} /></label>}
      <p role="status">{message}</p>
      <button className="primary" disabled={busy}>{titles[mode]}</button>
      <div className="flex justify-between">
        <button type="button" className="link" onClick={go(mode === "login" ? "register" : "login")}>
          {mode === "login" ? "Create account" : "Back to sign in"}
        </button>
        {mode === "login" && <button type="button" className="link" onClick={go("forgot")}>Forgot password?</button>}
      </div>
    </form>
  );
}

function App() {
  const [user, setUser] = useState<User | null>();
  useEffect(() => {
    if (resetToken) setUser(null);
    else restore().then((s) => setUser(s.user), () => setUser(null));
  }, []);
  if (user === undefined) return <p className="p-8">Loading…</p>;
  async function rename() {
    const name = prompt("Your name", user!.name)?.trim();
    if (!name) return;
    const res = await authed("/me", {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }),
    });
    setUser(await res.json());
  }

  if (!user) {
    return (
      <main className="mx-auto max-w-sm px-5 py-16">
        <h1 className="text-4xl font-semibold tracking-tight">Your documents, understood.</h1>
        <p className="mt-3 opacity-70">Upload your documents, ask questions, and discover the information that matters.</p>
        <div className="mt-8"><AuthForm onSignIn={setUser} /></div>
      </main>
    );
  }
  return (
    <main className="mx-auto max-w-7xl px-5 py-6">
      <header className="mb-6 flex flex-wrap items-center gap-4 border-b border-gray-400/40 pb-3">
        <h1 className="mr-auto text-2xl font-semibold">DocuMind</h1>
        <span className="break-all">{user.name} ({user.email})</span>
        <button className="link" onClick={rename}>Edit name</button>
        <button className="link" onClick={() => api("/auth/logout").then(() => setUser(null))}>Sign out</button>
      </header>
      <Library />
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
