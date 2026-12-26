import { useState } from "react";
import { Icon } from "./ui";

const apply = (theme: string) => { document.documentElement.style.colorScheme = theme; };
const saved = () => { try { return localStorage.getItem("theme"); } catch { return null; } };
const initial = saved() ?? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
apply(initial);

export function ThemeToggle() {
  const [theme, setTheme] = useState(initial);
  function toggle() {
    const next = theme === "dark" ? "light" : "dark";
    apply(next);
    setTheme(next);
    try { localStorage.setItem("theme", next); } catch { /* not saved */ }
  }
  const label = theme === "dark" ? "Light mode" : "Dark mode";
  return <button className="icon-btn" aria-label={label} title={label} onClick={toggle}><Icon name={theme === "dark" ? "sun" : "moon"} /></button>;
}
