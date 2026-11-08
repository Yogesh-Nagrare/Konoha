import { useEffect, useRef, useState } from "react";

// options: [{ value, label, group? }]. Consecutive options with the same group share a heading.
export default function Select({ value, options, onChange, disabled = false, label = "Choose", className = "" }) {
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(-1);
  const root = useRef(null);
  const list = useRef(null);
  const selected = options.find((o) => o.value === value);

  useEffect(() => {
    if (!open) return;
    const close = (e) => { if (!root.current?.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  useEffect(() => {
    if (open) list.current?.querySelector(`[data-i="${hi}"]`)?.scrollIntoView({ block: "nearest" });
  }, [open, hi]);

  const openList = () => {
    setHi(Math.max(0, options.findIndex((o) => o.value === value)));
    setOpen(true);
  };
  const pick = (o) => { onChange(o.value); setOpen(false); };

  function onKey(e) {
    if (disabled) return;
    if (!open) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) { e.preventDefault(); openList(); }
      return;
    }
    if (e.key === "Escape") setOpen(false);
    else if (e.key === "Tab") setOpen(false);
    else if (e.key === "ArrowDown") { e.preventDefault(); setHi((h) => Math.min(options.length - 1, h + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setHi((h) => Math.max(0, h - 1)); }
    else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); if (options[hi]) pick(options[hi]); }
  }

  const items = [];
  options.forEach((o, i) => {
    if (o.group && o.group !== options[i - 1]?.group) items.push(<li key={`g${i}`} className="select-group" role="presentation">{o.group}</li>);
    items.push(
      <li
        key={o.value}
        data-i={i}
        role="option"
        aria-selected={o.value === value}
        className={`select-opt${o.value === value ? " sel" : ""}${i === hi ? " hi" : ""}`}
        onMouseEnter={() => setHi(i)}
        onClick={() => pick(o)}
      >
        {o.label}
      </li>
    );
  });

  return (
    <div ref={root} className={`select ${open ? "open" : ""} ${className}`}>
      <button
        type="button"
        className="select-btn"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={label}
        onClick={() => (open ? setOpen(false) : openList())}
        onKeyDown={onKey}
      >
        <span>{selected?.label ?? "Choose..."}</span>
        <svg className="caret" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M2 4.5L7 10l5-5.5" />
        </svg>
      </button>
      {open && <ul ref={list} className="select-list" role="listbox">{items}</ul>}
    </div>
  );
}