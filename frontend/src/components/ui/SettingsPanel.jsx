// SettingsPanel.jsx — fixed: reads correct settings keys, draft state, save works
import { useState, useCallback } from "react";
import { useSettings } from "../../hooks/useSettings";
import { useToast } from "./Toast";

function Toggle({ id, checked, onChange }) {
  return (
    <label className="toggle" htmlFor={id} style={{ cursor: "pointer" }}>
      <input
        id={id} type="checkbox" checked={!!checked}
        onChange={e => onChange(e.target.checked)}
        style={{ display: "none" }}
      />
      <span className="toggle-track" style={{
        display: "inline-block", width: 40, height: 22, borderRadius: 11,
        background: checked ? "var(--accent, #2563eb)" : "#cbd5e1",
        position: "relative", transition: "background 0.2s",
      }}>
        <span style={{
          position: "absolute", top: 3, left: checked ? 20 : 3,
          width: 16, height: 16, borderRadius: "50%",
          background: "#fff", transition: "left 0.2s",
          boxShadow: "0 1px 3px rgba(0,0,0,0.2)",
        }} />
      </span>
    </label>
  );
}

function Row({ title, desc, children }) {
  return (
    <div style={{
      display: "flex", alignItems: "center", justifyContent: "space-between",
      padding: "10px 0", borderBottom: "1px solid #f1f5f9", gap: 12,
    }}>
      <div>
        <div style={{ fontWeight: 500, fontSize: "0.875rem", color: "#1e293b" }}>{title}</div>
        {desc && <div style={{ fontSize: "0.75rem", color: "#94a3b8", marginTop: 2 }}>{desc}</div>}
      </div>
      {children}
    </div>
  );
}

function SectionLabel({ children }) {
  return (
    <div style={{
      fontSize: "0.7rem", fontWeight: 700, letterSpacing: "0.08em",
      color: "#94a3b8", textTransform: "uppercase",
      margin: "16px 0 4px",
    }}>{children}</div>
  );
}

export default function SettingsPanel({ onClose }) {
  const ctx = useSettings();

  // Guard: if context isn't ready yet
  if (!ctx) return null;
  const { settings, update, reset } = ctx;

  // Local draft — user edits don't apply until Save
  const [draft, setDraft] = useState({ ...settings });
  const set = (k, v) => setDraft(d => ({ ...d, [k]: v }));

  const toast = useToast();

  const save = useCallback(() => {
    // Apply every draft key to global settings
    Object.entries(draft).forEach(([k, v]) => update(k, v));
    toast("Settings saved.", "success");
    onClose();
  }, [draft, update, toast, onClose]);

  const doReset = useCallback(() => {
    reset();
    toast("Settings reset to defaults.", "info");
    onClose();
  }, [reset, toast, onClose]);

  return (
    <div
      style={{
        position: "fixed", inset: 0, zIndex: 1000,
        background: "rgba(15,23,42,0.45)", backdropFilter: "blur(4px)",
        display: "flex", alignItems: "center", justifyContent: "center",
      }}
      onClick={e => e.target === e.currentTarget && onClose()}
    >
      <div style={{
        background: "#fff", borderRadius: 16, width: "min(440px, 94vw)",
        maxHeight: "88vh", overflowY: "auto",
        boxShadow: "0 20px 60px rgba(0,0,0,0.18)",
        padding: "24px 28px",
        animation: "fadeInUp 0.2s ease",
      }}>

        {/* Header */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 4 }}>
          <h3 style={{ margin: 0, fontSize: "1.05rem", fontWeight: 700, color: "#1e293b" }}>
            ⚙️ Settings
          </h3>
          <button
            onClick={onClose}
            style={{
              background: "none", border: "none", cursor: "pointer",
              fontSize: "1.1rem", color: "#94a3b8", padding: "4px 8px", borderRadius: 6,
            }}
          >✕</button>
        </div>

        {/* ── Answering ── */}
        <SectionLabel>Answering</SectionLabel>

        <Row title="Default Marks" desc="Used when no 'X marks' in your question">
          <select
            value={draft.defaultMarks}
            onChange={e => set("defaultMarks", Number(e.target.value))}
            style={{
              border: "1px solid #e2e8f0", borderRadius: 8, padding: "5px 10px",
              fontSize: "0.85rem", color: "#1e293b", cursor: "pointer",
            }}
          >
            {[1,2,3,4,5,6,7,8,9,10].map(m =>
              <option key={m} value={m}>{m} mark{m > 1 ? "s" : ""}</option>
            )}
          </select>
        </Row>

        {/* ── LLM ── */}
        <SectionLabel>Language Model</SectionLabel>

        <Row title="Temperature" desc="Higher = creative · Lower = precise">
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <input
              type="range" min="0" max="1" step="0.05"
              value={draft.temperature ?? 0.1}
              onChange={e => set("temperature", parseFloat(e.target.value))}
              style={{ width: 100, accentColor: "#2563eb", cursor: "pointer" }}
            />
            <span style={{ fontFamily: "monospace", fontSize: "0.8rem", color: "#2563eb", minWidth: 34 }}>
              {(draft.temperature ?? 0.1).toFixed(2)}
            </span>
          </div>
        </Row>

        <Row title="Max Tokens" desc="Maximum answer length">
          <select
            value={draft.maxTokens ?? 700}
            onChange={e => set("maxTokens", Number(e.target.value))}
            style={{
              border: "1px solid #e2e8f0", borderRadius: 8, padding: "5px 10px",
              fontSize: "0.85rem", color: "#1e293b", cursor: "pointer",
            }}
          >
            {[300, 500, 700, 1000, 1500].map(t =>
              <option key={t} value={t}>{t} tokens</option>
            )}
          </select>
        </Row>

        {/* ── Voice ── */}
        <SectionLabel>Voice</SectionLabel>

        <Row title="Voice Output" desc="Show 🔊 button on AI answers">
          <Toggle
            id="tog-voice"
            checked={draft.voiceEnabled ?? true}
            onChange={v => set("voiceEnabled", v)}
          />
        </Row>

        <Row title="Auto-play" desc="Read each answer aloud automatically">
          <Toggle
            id="tog-autoplay"
            checked={draft.autoPlay ?? false}
            onChange={v => set("autoPlay", v)}
          />
        </Row>

        {/* ── Display ── */}
        <SectionLabel>Display</SectionLabel>

        <Row title="Show Timestamps">
          <Toggle
            id="tog-ts"
            checked={draft.showTimestamps ?? true}
            onChange={v => set("showTimestamps", v)}
          />
        </Row>

        <Row title="Font Size">
          <select
            value={draft.fontSize ?? "medium"}
            onChange={e => set("fontSize", e.target.value)}
            style={{
              border: "1px solid #e2e8f0", borderRadius: 8, padding: "5px 10px",
              fontSize: "0.85rem", color: "#1e293b", cursor: "pointer",
            }}
          >
            <option value="small">Small</option>
            <option value="medium">Medium</option>
            <option value="large">Large</option>
          </select>
        </Row>

        {/* Hint */}
        <div style={{
          marginTop: 14, padding: "10px 14px", borderRadius: 10,
          background: "#eff6ff", border: "1px solid #bfdbfe",
          fontSize: "0.77rem", color: "#1e40af", lineHeight: 1.6,
        }}>
          💡 Current default: <strong>{draft.defaultMarks} mark{draft.defaultMarks > 1 ? "s" : ""}</strong>.
          Add <code style={{ background: "#dbeafe", padding: "1px 5px", borderRadius: 3 }}>"X marks"</code> to override per question.
        </div>

        {/* Action buttons */}
        <div style={{ display: "flex", gap: 10, marginTop: 18 }}>
          <button
            onClick={doReset}
            style={{
              flex: 1, padding: "10px 0", borderRadius: 10,
              border: "1px solid #e2e8f0", background: "#fff",
              color: "#64748b", fontWeight: 600, fontSize: "0.875rem",
              cursor: "pointer", transition: "all 0.15s",
            }}
            onMouseOver={e => e.target.style.background = "#f8fafc"}
            onMouseOut={e => e.target.style.background = "#fff"}
          >
            Reset defaults
          </button>
          <button
            onClick={save}
            style={{
              flex: 1, padding: "10px 0", borderRadius: 10,
              border: "none", background: "#2563eb",
              color: "#fff", fontWeight: 600, fontSize: "0.875rem",
              cursor: "pointer", transition: "all 0.15s",
            }}
            onMouseOver={e => e.target.style.background = "#1d4ed8"}
            onMouseOut={e => e.target.style.background = "#2563eb"}
          >
            Save &amp; Close
          </button>
        </div>

      </div>
    </div>
  );
}
