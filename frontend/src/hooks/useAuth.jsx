// useAuth.js — single consistent localStorage keys across all files
import { createContext, useContext, useState, useCallback, useMemo } from "react";

const Ctx = createContext(null);

// These exact keys must match api.js
const TOKEN_KEY = "ep_token";
const USER_KEY  = "ep_user";

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    try {
      const raw = localStorage.getItem(USER_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch { return null; }
  });

  const login = useCallback(data => {
    const u = {
      id:    data.user_id,
      name:  data.user_name,
      email: data.user_email,
    };
    localStorage.setItem(TOKEN_KEY, data.access_token);
    localStorage.setItem(USER_KEY,  JSON.stringify(u));
    setUser(u);
  }, []);

  const logout = useCallback(() => {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    setUser(null);
  }, []);

  const value = useMemo(
    () => ({ user, login, logout, isAuth: !!user }),
    [user, login, logout]
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useAuth = () => useContext(Ctx);
