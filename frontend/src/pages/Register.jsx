import { useState, useCallback } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { authAPI } from "../services/api";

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

function PasswordField({ name, label, placeholder, value, onChange }) {
  const [show, setShow] = useState(false);
  return (
    <div className="field">
      <label>{label}</label>
      <div className="pw-wrap">
        <input
          name={name}
          type={show ? "text" : "password"}
          placeholder={placeholder}
          value={value}
          onChange={onChange}
          autoComplete="new-password"
        />
        <button
          type="button"
          className="pw-eye"
          onClick={() => setShow(v => !v)}
          title={show ? "Hide password" : "Show password"}
        >
          {show ? <EyeClosed /> : <EyeOpen />}
        </button>
      </div>
    </div>
  );
}

export default function Register() {
  const navigate   = useNavigate();
  const { login }  = useAuth();
  const [form,    setForm]    = useState({ name:"", email:"", password:"", confirm:"" });
  const [error,   setError]   = useState("");
  const [loading, setLoading] = useState(false);

  const change = useCallback(e => {
    setForm(f => ({ ...f, [e.target.name]: e.target.value }));
    setError("");
  }, []);

  const submit = useCallback(async e => {
    e.preventDefault();
    if (!form.name || !form.email || !form.password) { setError("All fields required."); return; }
    if (form.password !== form.confirm) { setError("Passwords do not match."); return; }
    setLoading(true);
    try {
      const { data } = await authAPI.register({
        name: form.name, email: form.email, password: form.password,
      });
      login(data);
      navigate("/dashboard");
    } catch (err) {
      const d = err.response?.data?.detail;
      setError(Array.isArray(d) ? d[0]?.msg : d || "Registration failed.");
    } finally { setLoading(false); }
  }, [form, login, navigate]);

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="auth-logo">🚀</div>
        <h2>Create account</h2>
        <p className="auth-sub">Join ExamPrep — it's free</p>

        {error && <div className="alert alert-error">{error}</div>}

        <form onSubmit={submit}>
          <div className="field">
            <label>Full Name</label>
            <input name="name" type="text" placeholder="Jane Doe"
              value={form.name} onChange={change} autoFocus />
          </div>

          <div className="field">
            <label>Email</label>
            <input name="email" type="email" placeholder="you@example.com"
              value={form.email} onChange={change} autoComplete="email" />
          </div>

          <PasswordField
            name="password" label="Password"
            placeholder="Min 8 chars, 1 uppercase, 1 digit"
            value={form.password} onChange={change}
          />

          <PasswordField
            name="confirm" label="Confirm Password"
            placeholder="Repeat password"
            value={form.confirm} onChange={change}
          />

          <button className="btn btn-primary" type="submit" disabled={loading}>
            {loading ? "Creating…" : "Create Account →"}
          </button>
        </form>

        <div className="auth-switch">
          Already registered? <Link to="/login" className="link">Sign in</Link>
        </div>
      </div>
    </div>
  );
}
