import { useState, useCallback } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { authAPI } from "../services/api";

// Eye icon SVG components
function EyeOpen() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/>
      <circle cx="12" cy="12" r="3"/>
    </svg>
  );
}

function EyeClosed() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/>
      <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/>
      <line x1="1" y1="1" x2="23" y2="23"/>
    </svg>
  );
}

export default function Login() {
  const navigate          = useNavigate();
  const { login, isAuth } = useAuth();
  const [form,    setForm]    = useState({ email: "", password: "" });
  const [error,   setError]   = useState("");
  const [loading, setLoading] = useState(false);
  const [showPw,  setShowPw]  = useState(false);

  if (isAuth) { navigate("/dashboard", { replace: true }); return null; }

  const onChange = e => {
    setForm(f => ({ ...f, [e.target.name]: e.target.value }));
    setError("");
  };

  const submit = useCallback(async e => {
    e.preventDefault();
    if (!form.email || !form.password) { setError("Please fill in all fields."); return; }
    setLoading(true); setError("");
    try {
      const { data } = await authAPI.login(form);
      login(data);
      navigate("/dashboard", { replace: true });
    } catch (err) {
      const detail = err.response?.data?.detail || "";
      if (detail.includes("not registered")) setError("This email is not registered.");
      else if (detail.includes("Incorrect"))  setError("Incorrect password.");
      else                                    setError(detail || "Login failed. Please try again.");
    } finally { setLoading(false); }
  }, [form, login, navigate]);

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="auth-logo">🎓</div>
        <h2>Welcome back</h2>
        <p className="subtitle">Sign in to your ExamPrep account</p>

        {error && <div className="alert alert-error">{error}</div>}

        <form onSubmit={submit}>
          <div className="field">
            <label>Email Address</label>
            <input
              name="email" type="email"
              placeholder="you@example.com"
              value={form.email}
              onChange={onChange}
              autoFocus autoComplete="email"
            />
          </div>

          <div className="field">
            <label>Password</label>
            <div className="pw-wrap">
              <input
                name="password"
                type={showPw ? "text" : "password"}
                placeholder="••••••••"
                value={form.password}
                onChange={onChange}
                autoComplete="current-password"
              />
              <button
                type="button"
                className="pw-eye"
                onClick={() => setShowPw(v => !v)}
                title={showPw ? "Hide password" : "Show password"}
              >
                {showPw ? <EyeClosed /> : <EyeOpen />}
              </button>
            </div>
          </div>

          <button className="btn btn-primary" type="submit" disabled={loading}>
            {loading ? <span className="spinner" /> : "Sign In →"}
          </button>
        </form>

        <div className="auth-switch">
          No account?{" "}
          <Link to="/register" className="link-btn">Create one free</Link>
        </div>
      </div>
    </div>
  );
}
