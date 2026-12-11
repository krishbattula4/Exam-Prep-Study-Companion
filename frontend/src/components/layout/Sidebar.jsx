import { useRef, useCallback, memo, useEffect } from "react";
import { useAuth } from "../../hooks/useAuth";
import { DocSkeleton } from "../ui/Skeleton";

const TOKEN_KEY = "ep_token";

// SVG eye icon — clean, no emoji
function EyeIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/>
      <circle cx="12" cy="12" r="3"/>
    </svg>
  );
}

// Opens PDF in a full-screen overlay inside the app — no popup needed
function openPdf(docId, filename, onOpen) {
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) { alert("Not logged in."); return; }

  fetch(`http://localhost:8000/documents/${docId}/file`, {
    headers: { Authorization: `Bearer ${token}` },
  })
    .then(r => {
      if (!r.ok) return r.json().then(j => { throw new Error(j.detail || `Error ${r.status}`); });
      return r.blob();
    })
    .then(blob => {
      const url = URL.createObjectURL(blob);
      onOpen(url, filename);
      // Revoke after 5 minutes
      setTimeout(() => URL.revokeObjectURL(url), 300000);
    })
    .catch(err => alert(`Could not open PDF:\n${err.message}`));
}

// In-app PDF viewer overlay
export function PdfViewer({ url, filename, onClose }) {
  // Stop any playing voice when viewer mounts/unmounts or Escape pressed
  useEffect(() => {
    const onKey = e => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      // Stop voice when viewer closes
      if (window.speechSynthesis) window.speechSynthesis.cancel();
    };
  }, [onClose]);

  if (!url) return null;
  return (
    <div style={{
      position: "fixed", inset: 0, zIndex: 2000,
      background: "rgba(10,15,30,0.92)",
      display: "flex", flexDirection: "column",
    }}>
      {/* Toolbar */}
      <div style={{
        display: "flex", alignItems: "center", justifyContent: "space-between",
        padding: "10px 20px",
        background: "#0f172a",
        borderBottom: "1px solid #1e293b",
        flexShrink: 0,
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span style={{ fontSize: "1rem" }}>📄</span>
          <span style={{
            color: "#f1f5f9", fontWeight: 600, fontSize: "0.9rem",
            maxWidth: "60vw", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
          }}>
            {filename}
          </span>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          {/* Download button */}
          <a
            href={url} download={filename}
            style={{
              padding: "6px 14px", borderRadius: 8,
              background: "#1e40af", color: "#fff",
              textDecoration: "none", fontSize: "0.8rem", fontWeight: 600,
              display: "flex", alignItems: "center", gap: 5,
            }}
          >
            ⬇ Download
          </a>
          {/* Close button */}
          <button
            onClick={onClose}
            style={{
              padding: "6px 14px", borderRadius: 8,
              background: "#7f1d1d", color: "#fff", border: "none",
              fontSize: "0.8rem", fontWeight: 600, cursor: "pointer",
            }}
          >
            ✕ Close
          </button>
        </div>
      </div>

      {/* PDF iframe */}
      <iframe
        src={url}
        title={filename}
        style={{ flex: 1, border: "none", width: "100%", height: "100%" }}
      />
    </div>
  );
}

const DocItem = memo(({ doc, isActive, onSelect, onDelete, onView }) => (
  <div className={`doc-item${isActive ? " active" : ""}`}
    style={{ display: "flex", alignItems: "center", gap: 2 }}>

    {/* Main area — click to select doc for Q&A */}
    <button
      style={{
        all: "unset", display: "flex", alignItems: "center",
        gap: 8, flex: 1, cursor: "pointer", minWidth: 0,
        padding: "8px 6px",
      }}
      onClick={() => onSelect(doc)}
      title={`Chat with: ${doc.filename}`}
    >
      <span className="doc-icon">📄</span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className="doc-name">{doc.filename}</div>
        <div className="doc-pages">
          {doc.page_count || "?"}p · {doc.file_size_kb || "?"}KB
        </div>
      </div>
    </button>

    {/* 👁 View PDF — SVG eye icon */}
    <button
      onClick={e => { e.stopPropagation(); onView(doc); }}
      title="View PDF"
      style={{
        background: "none", border: "none", cursor: "pointer",
        padding: "5px 6px", borderRadius: 5, flexShrink: 0,
        color: "#94a3b8", display: "flex", alignItems: "center",
        transition: "color 0.15s, background 0.15s",
      }}
      onMouseOver={e => {
        e.currentTarget.style.color = "#2563eb";
        e.currentTarget.style.background = "#eff6ff";
      }}
      onMouseOut={e => {
        e.currentTarget.style.color = "#94a3b8";
        e.currentTarget.style.background = "none";
      }}
    >
      <EyeIcon />
    </button>

    {/* ✕ Delete */}
    <button
      className="btn-danger-sm"
      onClick={e => { e.stopPropagation(); onDelete(doc); }}
      title="Delete document"
      style={{ flexShrink: 0 }}
    >
      ✕
    </button>
  </div>
));
DocItem.displayName = "DocItem";

export default function Sidebar({
  docs, docsLoading, activeDoc, uploading, uploadProgress,
  onSelect, onDelete, onUpload, onSettings,
  onViewPdf,   // called with (blobUrl, filename) — Dashboard shows the overlay
}) {
  const { user, logout } = useAuth();
  const fileRef = useRef(null);

  const handleFile = useCallback(e => {
    const f = e.target.files?.[0];
    if (f) { onUpload(f); e.target.value = ""; }
  }, [onUpload]);

  const handleView = useCallback(doc => {
    openPdf(doc.id, doc.filename, onViewPdf);
  }, [onViewPdf]);

  return (
    <aside className="sidebar">
      {/* Brand + user */}
      <div className="sidebar-head">
        <div className="sidebar-brand">
          <div className="sidebar-brand-icon">📖</div>
          <div className="sidebar-brand-name">ExamPrep</div>
        </div>
        <div className="sidebar-user">
          <div className="sidebar-avatar">{user?.name?.[0]?.toUpperCase()}</div>
          <div>
            <div className="sidebar-username">{user?.name}</div>
            <div className="sidebar-role">Student</div>
          </div>
        </div>
      </div>

      {/* Doc list */}
      <div className="sidebar-docs">
        <div className="sidebar-sec-label">My Documents</div>
        {docsLoading
          ? <DocSkeleton />
          : docs.length === 0
            ? <div className="sidebar-empty">No documents yet.<br />Upload a PDF below.</div>
            : docs.map(d => (
              <DocItem
                key={d.id} doc={d}
                isActive={activeDoc?.id === d.id}
                onSelect={onSelect}
                onDelete={onDelete}
                onView={handleView}
              />
            ))
        }
      </div>

      {/* Footer */}
      <div className="sidebar-footer">
        {uploading ? (
          <div className="progress-wrap">
            <div className="progress-label">Indexing… {uploadProgress}%</div>
            <div className="progress-bar">
              <div className="progress-fill" style={{ width: `${uploadProgress}%` }} />
            </div>
          </div>
        ) : (
          <button className="upload-btn" onClick={() => fileRef.current?.click()}>
            + Upload PDF
          </button>
        )}
        <input ref={fileRef} type="file" accept=".pdf"
          style={{ display: "none" }} onChange={handleFile} />

        <div className="sidebar-actions">
          <button className="btn-sm" onClick={onSettings}>⚙ Settings</button>
          <button className="btn-sm" onClick={logout}>↪ Sign out</button>
        </div>
      </div>
    </aside>
  );
}
