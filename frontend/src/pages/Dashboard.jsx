// Dashboard.jsx — clean, no broken API calls, doc select always works
import { useState, useEffect, useRef, useCallback, useReducer } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth }     from "../hooks/useAuth";
import { useSettings } from "../hooks/useSettings";
import { useToast }    from "../components/ui/Toast";
import useMic          from "../hooks/useMic";
import { docsAPI, qaAPI } from "../services/api";
import Sidebar, { PdfViewer } from "../components/layout/Sidebar";
import ChatMessage     from "../components/chat/ChatMessage";
import SettingsPanel   from "../components/ui/SettingsPanel";

// ── Smart suggestions (static — no extra API call needed) ─────────────────────
const SUGGESTIONS = [
  "Summarize this PDF",
  "What are the key topics in this document?",
  "Give possible 5 mark questions from this PDF",
  "Explain the main concepts from this document",
];

// ── Reducer ───────────────────────────────────────────────────────────────────
const INIT = {
  docs:[], activeDoc:null, messages:[],
  stats:{ total_docs:0, total_questions:0, total_pages:0 },
  docsLoading:true, histLoading:false,
  uploading:false, uploadPct:0,
  asking:false, showSugg:false,
};

function rd(s, a) {
  switch (a.t) {
    case "DOCS":       return { ...s, docs:a.v, docsLoading:false };
    case "STATS":      return { ...s, stats:a.v };
    case "SET_ACTIVE": return { ...s, activeDoc:a.v, messages:[], histLoading:true, showSugg:false };
    case "HIST":       return { ...s, messages:a.v, histLoading:false,
                                showSugg: a.v.length === 0 }; // show suggestions on empty history
    case "PUSH":       return { ...s, messages:[...s.messages, a.v] };
    case "TOKEN": {
      const m = [...s.messages];
      m[m.length-1] = { ...m[m.length-1], text:(m[m.length-1].text||"")+a.v };
      return { ...s, messages:m };
    }
    case "DONE": {
      const m = [...s.messages];
      m[m.length-1] = { ...m[m.length-1], streaming:false,
                        time:new Date().toISOString(), sources:a.sources||"" };
      return { ...s, messages:m, asking:false };
    }
    case "STOP": {
      const m = [...s.messages];
      if (m.length && m[m.length-1].streaming) {
        m[m.length-1] = { ...m[m.length-1], streaming:false, stopped:true };
      }
      return { ...s, messages:m, asking:false };
    }
    case "REPLACE_TAIL": {
      // For edit: replace from index a.idx onward with new user bubble
      return { ...s,
        messages:[...s.messages.slice(0, a.idx), a.userMsg],
        asking:true };
    }
    case "CLEAR":     return { ...s, messages:[], showSugg:true };
    case "HIDE_SUGG": return { ...s, showSugg:false };
    case "UPLOADING": return { ...s, uploading:a.v, uploadPct:0 };
    case "PCT":       return { ...s, uploadPct:a.v };
    case "ADD_DOC":   return { ...s, docs:[a.v,...s.docs] };
    case "DEL_DOC":   return {
      ...s,
      docs:      s.docs.filter(d=>d.id!==a.v),
      activeDoc: s.activeDoc?.id===a.v ? null : s.activeDoc,
      messages:  s.activeDoc?.id===a.v ? []   : s.messages,
    };
    case "ASKING":    return { ...s, asking:a.v };
    default:          return s;
  }
}

// ── Helpers ───────────────────────────────────────────────────────────────────
const MARKS_RE = /\b(\d{1,2})\s*(?:marks?|m)\b/i;
function extractMarks(q, def=5) {
  const m = q.match(MARKS_RE);
  if (!m) return { clean:q.trim(), marks:def };
  const marks = Math.min(10, Math.max(1, parseInt(m[1])));
  const clean = q.replace(MARKS_RE,"").replace(/\s{2,}/g," ").trim().replace(/[,?.]+$/,"");
  return { clean, marks };
}

function histToMsgs(rows) {
  return rows.flatMap(row => [
    { id:`q-${row.id}`, role:"user", text:row.question, time:row.asked_at,
      streaming:false, marks:row.marks },
    { id:`a-${row.id}`, role:"ai",   text:row.answer,   time:row.asked_at,
      streaming:false, marks:row.marks, sources:row.sources||"" },
  ]);
}

function fmtDate(ts) {
  if (!ts) return "";
  try { return new Date(ts).toLocaleDateString([],{month:"short",day:"numeric",year:"numeric"}); }
  catch { return ""; }
}

// ── Stream reader ─────────────────────────────────────────────────────────────
async function readStream(resp, onToken, onDone) {
  const reader  = resp.body.getReader();
  const decoder = new TextDecoder();
  let   buf     = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream:true });
    const lines = buf.split("\n"); buf = lines.pop();
    for (const line of lines) {
      if (!line.startsWith("data: ")) continue;
      let p; try { p = JSON.parse(line.slice(6)); } catch { continue; }
      if (p.token !== undefined) onToken(p.token);
      if (p.done) onDone(p);
    }
  }
}

// ── Component ─────────────────────────────────────────────────────────────────
export default function Dashboard() {
  const { user, isAuth } = useAuth();
  const settCtx          = useSettings();
  const settings         = settCtx?.settings ?? { defaultMarks:5 };
  const navigate         = useNavigate();
  const toast            = useToast();

  const [s, d]              = useReducer(rd, INIT);
  const [input, setInput]   = useState("");
  const [showSett, setSett]   = useState(false);
  const [pdfView, setPdfView] = useState({ url:null, filename:"" });

  const bottomRef = useRef(null);
  const taRef     = useRef(null);
  const abortRef  = useRef(null);

  // ── Global voice stop — called on PDF close, doc delete, doc switch ──────
  const stopVoice = useCallback(() => {
    if (window.speechSynthesis) window.speechSynthesis.cancel();
  }, []);

  // ── Mic ───────────────────────────────────────────────────────────────────
  const mic = useMic({
    onResult: useCallback(text => {
      setInput(text);
      if (taRef.current) {
        taRef.current.style.height = "auto";
        taRef.current.style.height = `${Math.min(taRef.current.scrollHeight,120)}px`;
      }
    }, []),
    onError: useCallback(err => toast(`Mic: ${err}`, "error"), [toast]),
  });

  useEffect(() => { if (!isAuth) navigate("/login"); }, [isAuth, navigate]);

  // ── Load docs + stats on mount ────────────────────────────────────────────
  useEffect(() => {
    if (!isAuth) return;
    Promise.all([docsAPI.list(), qaAPI.stats()])
      .then(([{data:docs},{data:stats}]) => {
        d({t:"DOCS",v:docs});
        d({t:"STATS",v:stats});
      })
      .catch(() => { d({t:"DOCS",v:[]}); toast("Could not load documents.","error"); });
  }, [isAuth]);

  // ── Load history when doc selected ───────────────────────────────────────
  // This effect MUST NOT crash — any failure still dispatches HIST with []
  useEffect(() => {
    if (!s.activeDoc) return;
    qaAPI.history(s.activeDoc.id)
      .then(({ data }) => d({ t:"HIST", v:histToMsgs(data) }))
      .catch(() => d({ t:"HIST", v:[] }));          // always unblock histLoading
  }, [s.activeDoc?.id]);

  // ── Auto-scroll ───────────────────────────────────────────────────────────
  useEffect(() => { bottomRef.current?.scrollIntoView({behavior:"smooth"}); },
    [s.messages.length]);
  const lastText = s.messages[s.messages.length-1]?.text;
  useEffect(() => {
    if (s.asking) bottomRef.current?.scrollIntoView({behavior:"smooth"});
  }, [lastText, s.asking]);

  // ── Upload ────────────────────────────────────────────────────────────────
  const handleUpload = useCallback(async file => {
    d({t:"UPLOADING",v:true});
    const fd = new FormData(); fd.append("file", file);
    let pct = 0;
    const tick = setInterval(()=>{ pct=Math.min(pct+3,88); d({t:"PCT",v:pct}); }, 250);
    try {
      const {data:doc} = await docsAPI.upload(fd);
      clearInterval(tick); d({t:"PCT",v:100});
      setTimeout(()=>{
        d({t:"UPLOADING",v:false});
        d({t:"ADD_DOC",v:doc});
        d({t:"SET_ACTIVE",v:doc});
        d({t:"STATS",v:{...s.stats,
          total_docs:  s.stats.total_docs+1,
          total_pages: s.stats.total_pages+(doc.page_count||0)}});
        toast(`"${doc.filename}" indexed!`, "success");
      }, 350);
    } catch(err) {
      clearInterval(tick); d({t:"UPLOADING",v:false});
      toast(err.response?.data?.detail || "Upload failed.", "error");
    }
  }, [s.stats, toast]);

  // ── Delete ────────────────────────────────────────────────────────────────
  const handleDelete = useCallback(async doc => {
    if (!window.confirm(`Delete "${doc.filename}"?`)) return;
    stopVoice();
    d({t:"DEL_DOC",v:doc.id});
    docsAPI.delete(doc.id).catch(()=>toast("Delete failed.","error"));
  }, [toast]);

  // ── Stop generation ───────────────────────────────────────────────────────
  const handleStop = useCallback(() => {
    abortRef.current?.abort();
    d({t:"STOP"});
  }, []);

  // ── Ask / re-ask (shared stream logic) ───────────────────────────────────
  const runAsk = useCallback(async (rawQuestion) => {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;

    // Push empty AI bubble
    d({t:"PUSH", v:{id:"a-stream", role:"ai", text:"", time:null, streaming:true,
                    marks:extractMarks(rawQuestion, settings.defaultMarks).marks, sources:""}});
    d({t:"ASKING", v:true});

    try {
      const resp = await qaAPI.askStream(s.activeDoc.id, rawQuestion, ctrl.signal);
      if (!resp.ok) {
        const err = await resp.json().catch(()=>({}));
        throw new Error(err.detail || `HTTP ${resp.status}`);
      }
      await readStream(
        resp,
        token => d({t:"TOKEN", v:token}),
        p     => d({t:"DONE", sources:p.sources||""})
      );
    } catch(err) {
      if (err.name === "AbortError") return;
      d({t:"TOKEN", v:` ⚠️ ${err.message || "Stream error. Is the backend running?"}`});
      d({t:"DONE", sources:""});
    }
  }, [s.activeDoc, settings.defaultMarks]);

  // ── Handle send (new question) ────────────────────────────────────────────
  const handleAsk = useCallback(async (override) => {
    const raw = (override || input).trim();
    if (!raw || !s.activeDoc || s.asking) return;

    const { clean, marks } = extractMarks(raw, settings.defaultMarks);
    setInput("");
    if (taRef.current) { taRef.current.style.height="auto"; taRef.current.focus(); }
    if (mic.listening) mic.stop();
    d({t:"HIDE_SUGG"});

    // Push user bubble immediately
    d({t:"PUSH", v:{id:`q-${Date.now()}`, role:"user", text:clean,
                    time:new Date().toISOString(), streaming:false, marks}});
    await runAsk(raw);
  }, [input, s.activeDoc, s.asking, settings.defaultMarks, mic, runAsk]);

  // ── Handle edit (replace from that message onward) ────────────────────────
  const handleEdit = useCallback(async (msgIndex, newText) => {
    if (!s.activeDoc || s.asking) return;
    const { clean, marks } = extractMarks(newText, settings.defaultMarks);
    d({t:"REPLACE_TAIL", idx:msgIndex,
       userMsg:{id:`q-${Date.now()}`, role:"user", text:clean,
                time:new Date().toISOString(), streaming:false, marks}});
    await runAsk(newText);
  }, [s.activeDoc, s.asking, settings.defaultMarks, runAsk]);

  const onKey = useCallback(e => {
    if (e.key==="Enter" && !e.shiftKey) { e.preventDefault(); handleAsk(); }
  }, [handleAsk]);

  const handleClear = useCallback(async () => {
    if (!s.activeDoc) return;
    d({t:"CLEAR"});
    qaAPI.clearHistory(s.activeDoc.id).catch(()=>{});
  }, [s.activeDoc]);

  if (!isAuth) return null;

  return (
    <>
      <div className="dashboard page-in">
        <Sidebar
          docs={s.docs}
          docsLoading={s.docsLoading}
          activeDoc={s.activeDoc}
          uploading={s.uploading}
          uploadProgress={s.uploadPct}
          onSelect={doc => { stopVoice(); d({t:"SET_ACTIVE", v:doc}); }}
          onDelete={handleDelete}
          onUpload={handleUpload}
          onSettings={() => setSett(true)}
          onViewPdf={(url, filename) => setPdfView({ url, filename })}
        />

        <div className="main">
          {s.activeDoc ? (
            <>
              {/* ── Header ── */}
              <div className="chat-header">
                <div className="chat-header-left">
                  <div className="chat-header-icon">📄</div>
                  <div>
                    <div className="chat-header-name">{s.activeDoc.filename}</div>
                    <div className="chat-header-meta">
                      {s.activeDoc.page_count||"?"} pages · {fmtDate(s.activeDoc.uploaded_at)}
                    </div>
                  </div>
                  <span className="chat-header-badge">PDF-ONLY · MARKS-AWARE</span>
                </div>
                <div className="chat-header-actions">
                  <button className="btn-sm danger" onClick={handleClear}>🗑 Clear</button>
                  <button className="btn-sm" onClick={()=>setSett(true)}>⚙️</button>
                </div>
              </div>

              {/* ── Messages ── */}
              <div className="messages">
                {s.histLoading ? (
                  <div style={{padding:"1.5rem",display:"flex",flexDirection:"column",gap:14}}>
                    {[1,2,3].map(i=><div key={i} className="skeleton skel-chat"/>)}
                  </div>
                ) : s.messages.length === 0 ? (
                  <div className="msg-empty">
                    <div className="msg-empty-icon">💬</div>
                    <div className="msg-empty-title">Ready to answer</div>
                    <div className="msg-empty-hint">
                      Ask anything from this PDF.<br/>
                      Add marks: <em style={{color:"var(--accent)"}}>
                        "What is SQL? 5 marks"
                      </em>
                    </div>
                  </div>
                ) : (
                  s.messages.map((m, idx) => (
                    <ChatMessage
                      key={m.id}
                      role={m.role}
                      text={m.text}
                      time={m.time}
                      streaming={m.streaming}
                      marks={m.marks}
                      sources={m.sources}
                      stopped={m.stopped}
                      onEdit={m.role==="user"
                        ? newText => handleEdit(idx, newText)
                        : undefined}
                    />
                  ))
                )}
                <div ref={bottomRef}/>
              </div>

              {/* ── Suggestions — shown after upload with no history ── */}
              {s.showSugg && s.messages.length === 0 && (
                <div className="suggestions-bar">
                  <span className="sugg-label">💡 Try asking:</span>
                  <div className="sugg-chips">
                    {SUGGESTIONS.map(q => (
                      <button key={q} className="sugg-chip"
                        onClick={() => handleAsk(q)}>
                        {q}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* ── Input bar ── */}
              <div className="input-bar">
                <div className="input-hint">
                  💡 Default: <strong>{settings.defaultMarks} marks</strong> — add "X marks" to override
                </div>
                <div className="input-wrap">
                  <textarea
                    ref={taRef} rows={1}
                    placeholder={
                      mic.listening ? "🎤 Listening… speak now" :
                      s.asking      ? "Generating answer…" :
                      `Ask a question… (e.g. 'What is SQL? ${settings.defaultMarks} marks')`
                    }
                    value={input}
                    disabled={s.asking}
                    onChange={e => {
                      setInput(e.target.value);
                      e.target.style.height = "auto";
                      e.target.style.height = `${Math.min(e.target.scrollHeight,120)}px`;
                    }}
                    onKeyDown={onKey}
                  />

                  {/* Mic */}
                  {mic.supported && (
                    <button
                      className={`mic-btn${mic.listening?" mic-active":""}`}
                      onClick={mic.listening ? mic.stop : mic.start}
                      disabled={s.asking} title="Speak question" type="button"
                    >
                      {mic.listening ? <span className="mic-pulse">🎤</span> : (
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                          <path d="M12 1a4 4 0 0 1 4 4v7a4 4 0 0 1-8 0V5a4 4 0 0 1 4-4zm0 2a2 2 0 0 0-2 2v7a2 2 0 0 0 4 0V5a2 2 0 0 0-2-2zm7 9a7 7 0 0 1-14 0H3a9 9 0 0 0 8 8.94V23h2v-3.06A9 9 0 0 0 21 12h-2z"/>
                        </svg>
                      )}
                    </button>
                  )}

                  {/* Stop / Send */}
                  {s.asking ? (
                    <button className="stop-btn" onClick={handleStop} title="Stop generation">
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                        <rect x="3" y="3" width="18" height="18" rx="2"/>
                      </svg>
                    </button>
                  ) : (
                    <button className="send-btn" onClick={()=>handleAsk()}
                      disabled={!input.trim()} title="Send (Enter)">→</button>
                  )}
                </div>
              </div>
            </>
          ) : (
            /* ── Landing ── */
            <div className="landing-state">
              <div className="landing-greeting">
                Good to see you, {user?.name?.split(" ")[0]} 👋
              </div>
              <p className="landing-sub">Select a document or upload a PDF to start.</p>
              <div className="stat-grid">
                {[
                  {l:"Documents",      v:s.stats.total_docs},
                  {l:"Questions Asked", v:s.stats.total_questions},
                  {l:"Pages Indexed",  v:s.stats.total_pages},
                ].map(st => (
                  <div className="stat-card" key={st.l}>
                    <div className="stat-value">{st.v}</div>
                    <div className="stat-label">{st.l}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {showSett && <SettingsPanel onClose={()=>setSett(false)} />}
      {pdfView.url && (
        <PdfViewer
          url={pdfView.url}
          filename={pdfView.filename}
          onClose={() => { stopVoice(); setPdfView({ url:null, filename:"" }); }}
        />
      )}
    </>
  );
}
