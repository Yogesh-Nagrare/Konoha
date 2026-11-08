export default function LanguageTabs({ languages, active, onChange }) {
  return (
    <div className="tabs" role="tablist">
      {languages.map((l) => (
        <button
          key={l.code}
          role="tab"
          aria-selected={l.code === active}
          className={`tab ${l.code === active ? "on" : ""}`}
          onClick={() => onChange(l.code)}
        >
          {l.name}
        </button>
      ))}
    </div>
  );
}