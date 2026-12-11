import { useState } from "react";
import { useSettings } from "../hooks/useSettings";
import { useToast } from "../components/ui/Toast";

function Toggle({ checked, onChange }) {
  return (
    <label className="toggle">
      <input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} />
      <div className="toggle-track"/>
      <div className="toggle-thumb"/>
    </label>
  );
}

export default function Settings() {
  const { settings, save } = useSettings();
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const [local, setLocal] = useState(settings);

  const handleSave = async () => {
    setSaving(true);
    try { await save(local); toast("Settings saved!", "success"); }
    catch { toast("Failed to save.", "error"); }
    finally { setSaving(false); }
  };

  return (
    <div className="settings-page page-in">
      <div className="settings-header">
        <h2>Settings</h2>
        <p style={{color:"var(--text-2)", fontSize:"0.85rem"}}>
          Customize your ExamPrep experience
        </p>
      </div>

      {/* Appearance */}
      <div className="settings-card">
        <h3>Appearance</h3>
        <div className="setting-row">
          <div>
            <div className="setting-label">Theme</div>
            <div className="setting-desc">Choose light or dark interface</div>
          </div>
          <select className="setting-select" value={local.theme}
            onChange={e => setLocal(s => ({ ...s, theme: e.target.value }))}>
            <option value="light">☀️ Light</option>
            <option value="dark">🌙 Dark</option>
          </select>
        </div>
        <div className="setting-row">
          <div>
            <div className="setting-label">Font Size</div>
            <div className="setting-desc">Adjust text size across the app</div>
          </div>
          <select className="setting-select" value={local.font_size}
            onChange={e => setLocal(s => ({ ...s, font_size: e.target.value }))}>
            <option value="small">Small</option>
            <option value="medium">Medium</option>
            <option value="large">Large</option>
          </select>
        </div>
      </div>

      {/* Answering */}
      <div className="settings-card">
        <h3>Answering</h3>
        <div className="setting-row">
          <div>
            <div className="setting-label">Default Marks</div>
            <div className="setting-desc">Used when no marks specified in question</div>
          </div>
          <select className="setting-select" value={local.default_marks}
            onChange={e => setLocal(s => ({ ...s, default_marks: parseInt(e.target.value) }))}>
            {[1,2,3,4,5,6,7,8,9,10].map(n => (
              <option key={n} value={n}>{n} mark{n>1?"s":""}</option>
            ))}
          </select>
        </div>
        <div className="setting-row">
          <div>
            <div className="setting-label">Voice Output</div>
            <div className="setting-desc">Show 🔊 Play button after answers</div>
          </div>
          <Toggle checked={local.voice_enabled}
            onChange={v => setLocal(s => ({ ...s, voice_enabled: v }))} />
        </div>
      </div>

      {/* Marks guide */}
      <div className="settings-card">
        <h3>Marks Guide</h3>
        {[
          { range:"1–2 marks", desc:"2–3 sentences, max 60 words. Direct and concise." },
          { range:"3–5 marks", desc:"Introduction + 3–5 bullet points. 150–250 words." },
          { range:"6–10 marks", desc:"Heading + structured explanation. 400–600 words, academic style." },
        ].map(g => (
          <div className="setting-row" key={g.range}>
            <div>
              <div className="setting-label">{g.range}</div>
              <div className="setting-desc">{g.desc}</div>
            </div>
            <span className="marks-chip">{g.range.split("–")[0]}m</span>
          </div>
        ))}
        <p style={{fontSize:"0.75rem", color:"var(--text-3)", marginTop:"0.75rem"}}>
          Add marks to your question: "Explain recursion 5 marks" or "What is OOP? (3m)"
        </p>
      </div>

      <button className="btn btn-primary" style={{maxWidth:200}} onClick={handleSave} disabled={saving}>
        {saving ? "Saving…" : "Save Settings"}
      </button>
    </div>
  );
}
