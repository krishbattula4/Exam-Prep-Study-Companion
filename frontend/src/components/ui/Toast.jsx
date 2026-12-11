import { useState, useCallback, useEffect, createContext, useContext, useRef } from "react";
const Ctx = createContext(null);
let _push = null;
export function ToastProvider({ children }) {
  const [toasts, set] = useState([]);
  const n = useRef(0);
  const push = useCallback((msg, type="info", ms=3000) => {
    const id = ++n.current;
    set(t => [...t, { id, msg, type }]);
    setTimeout(() => set(t => t.filter(x => x.id !== id)), ms);
  }, []);
  useEffect(() => { _push = push; return () => { _push = null; }; }, [push]);
  return <Ctx.Provider value={push}>
    {children}
    <div className="toast-wrap">
      {toasts.map(t => <div key={t.id} className={`toast ${t.type}`}>{t.msg}</div>)}
    </div>
  </Ctx.Provider>;
}
export const useToast = () => useContext(Ctx);
export const toast = (msg, type, ms) => _push?.(msg, type, ms);
