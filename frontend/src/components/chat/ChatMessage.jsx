// ChatMessage.jsx — browser SpeechSynthesis for instant voice (no backend call)
import { useState, useCallback, useRef, useEffect, memo } from "react";
import { useSettings } from "../../hooks/useSettings";

// ── Browser TTS — zero latency, no network call ───────────────────────────────
function VoiceBtn({ text }) {
  const [st, set]  = useState("idle"); // idle | playing | error
  const uttRef     = useRef(null);

  // Cancel if component unmounts while playing
  useEffect(() => () => {
    if (uttRef.current) window.speechSynthesis?.cancel();
  }, []);

  const stop = useCallback(() => {
    window.speechSynthesis?.cancel();
    uttRef.current = null;
    set("idle");
  }, []);

  const play = useCallback(() => {
    if (st === "playing") { stop(); return; }
    if (!window.speechSynthesis) { set("error"); return; }

    window.speechSynthesis.cancel(); // stop any other utterance

    const utt = new SpeechSynthesisUtterance(text);
    utt.lang  = "en-US";
    utt.rate  = 1.05;   // slightly faster than default — feels snappier
    utt.pitch = 1;
    utt.volume = 1;

    // Pick a good English voice if available
    const voices = window.speechSynthesis.getVoices();
    const preferred = voices.find(v =>
      v.lang.startsWith("en") && (v.name.includes("Google") || v.name.includes("Natural"))
    ) || voices.find(v => v.lang.startsWith("en"));
    if (preferred) utt.voice = preferred;

    utt.onstart = () => set("playing");
    utt.onend   = () => { uttRef.current = null; set("idle"); };
    utt.onerror = () => { uttRef.current = null; set("error"); setTimeout(() => set("idle"), 2000); };

    uttRef.current = utt;
    set("playing");
    window.speechSynthesis.speak(utt);
  }, [st, stop, text]);

  const isPlaying = st === "playing";

  return (
    <button
      className={`voice-btn${isPlaying ? " playing" : ""}`}
      onClick={play}
      title={isPlaying ? "Stop audio" : "Read aloud"}
      style={isPlaying ? { background: "#fee2e2", color: "#dc2626", borderColor: "#fca5a5" } : {}}
    >
      {st === "error"
        ? "⚠️"
        : isPlaying
          ? <><StopIcon /> Stop</>
          : <><SpeakIcon /> Play</>
      }
    </button>
  );
}

function SpeakIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" style={{marginRight:3}}>
      <path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02z"/>
    </svg>
  );
}

function StopIcon() {
  return (
    <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" style={{marginRight:3}}>
      <rect x="3" y="3" width="18" height="18" rx="2"/>
    </svg>
  );
}

// ── Source references ─────────────────────────────────────────────────────────
function Sources({ sources }) {
  const [open, setOpen] = useState(false);
  if (!sources) return null;
  const parts = sources.split(" · ").filter(Boolean);
  if (!parts.length) return null;
  return (
    <div className="sources-wrap">
      <button className="sources-toggle" onClick={() => setOpen(o => !o)}>
        📎 {parts.length} source{parts.length > 1 ? "s" : ""} {open ? "▲" : "▼"}
      </button>
      {open && (
        <div className="sources-list">
          {parts.map((s, i) => <span key={i} className="source-chip">{s}</span>)}
        </div>
      )}
    </div>
  );
}

// ── Main ──────────────────────────────────────────────────────────────────────
function ChatMessage({ role, text, time, streaming=false, marks, sources, stopped, onEdit }) {
  const ctx      = useSettings();
  const settings = ctx?.settings ?? {};

  const [editing,  setEditing]  = useState(false);
  const [editText, setEditText] = useState(text || "");
  const taRef = useRef(null);

  const isUser  = role === "user";
  const isNoAns = !isUser && text?.startsWith("The answer is not available");
  const isEmpty = !text;

  const fmtTime = ts => {
    if (!ts) return "";
    try { return new Date(ts).toLocaleTimeString([], { hour:"2-digit", minute:"2-digit" }); }
    catch { return ""; }
  };

  const startEdit = useCallback(() => {
    setEditText(text || "");
    setEditing(true);
    setTimeout(() => {
      if (taRef.current) {
        taRef.current.focus();
        taRef.current.style.height = "auto";
        taRef.current.style.height = `${taRef.current.scrollHeight}px`;
      }
    }, 30);
  }, [text]);

  const submitEdit = useCallback(() => {
    const t = editText.trim();
    if (!t || t === text) { setEditing(false); return; }
    setEditing(false);
    onEdit?.(t);
  }, [editText, text, onEdit]);

  const onKey = e => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submitEdit(); }
    if (e.key === "Escape") setEditing(false);
  };

  const fontSizeMap = { small:"0.8rem", medium:"0.875rem", large:"0.975rem" };
  const fontSize    = fontSizeMap[settings.fontSize || "medium"];
  const showVoice   = !isUser && !isNoAns && !streaming && text && (settings.voiceEnabled ?? true);

  return (
    <div className={`bubble-row${isUser ? " user" : ""}`}>
      <div className={`bubble-av${isUser ? " usr" : " ai"}`}>
        {isUser ? "🧑" : "🎓"}
      </div>

      <div className={`bubble-body${isUser ? " user-body" : ""}`}>
        {!isUser && marks && !isNoAns && (
          <span className="marks-chip">{marks} mark{marks > 1 ? "s" : ""}</span>
        )}

        {isUser && editing ? (
          <div className="bubble-edit-wrap">
            <textarea ref={taRef} className="bubble-edit-ta"
              value={editText} rows={1}
              onChange={e => {
                setEditText(e.target.value);
                e.target.style.height = "auto";
                e.target.style.height = `${e.target.scrollHeight}px`;
              }}
              onKeyDown={onKey}
            />
            <div className="bubble-edit-actions">
              <button className="edit-save-btn"   onClick={submitEdit}>Send ↵</button>
              <button className="edit-cancel-btn" onClick={() => setEditing(false)}>Cancel</button>
            </div>
          </div>
        ) : (
          <div
            className={`bubble${isUser?" user":" ai"}${isNoAns?" no-ans":""}${stopped?" stopped":""}`}
            style={{ fontSize }}
          >
            {isEmpty && streaming
              ? <span style={{opacity:0.4}}>Thinking<span className="stream-cursor"/></span>
              : <>{text}{streaming && <span className="stream-cursor"/>}</>
            }
            {stopped && <span className="stopped-tag">⏹ Generation stopped</span>}
          </div>
        )}

        {!isUser && !streaming && sources && <Sources sources={sources} />}

        <div className="bubble-meta">
          {(settings.showTimestamps ?? true) && time && !streaming && (
            <span className="bubble-time">{fmtTime(time)}</span>
          )}
          {isUser && !streaming && !editing && (
            <button className="edit-btn" onClick={startEdit} title="Edit question">✏️</button>
          )}
          {showVoice && <VoiceBtn text={text} />}
        </div>
      </div>
    </div>
  );
}

export default memo(ChatMessage);
