import { StrictMode, useEffect, useState, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import { api, authed, restore, type Session, type User } from "./api";
import { dialog, Icon } from "./ui";
import { ThemeToggle } from "./ThemeToggle";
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
    const name = await dialog("Edit your name", "Save", user!.name);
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
    <Library account={
      <div className="flex items-center gap-1 border-t border-[var(--line)] pt-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[var(--accent)]/15 font-bold text-[var(--accent)]">{user.name.charAt(0).toUpperCase()}</span>
        <span className="mx-1 min-w-0 flex-1 truncate text-sm font-semibold" title={user.name}>{user.name}</span>
        <ThemeToggle />
        <button className="icon-btn" aria-label="Edit name" title="Edit name" onClick={rename}><Icon name="edit" /></button>
        <button className="icon-btn" aria-label="Sign out" title="Sign out" onClick={() => api("/auth/logout").then(() => setUser(null))}><Icon name="logout" /></button>
      </div>
    } />
  );
}

createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
