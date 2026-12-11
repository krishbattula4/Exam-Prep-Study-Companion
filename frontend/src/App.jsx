import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider, useAuth } from "./hooks/useAuth";
import { SettingsProvider } from "./hooks/useSettings";
import { ToastProvider } from "./components/ui/Toast";
import Splash    from "./pages/Splash";
import Login     from "./pages/Login";
import Register  from "./pages/Register";
import Dashboard from "./pages/Dashboard";
import "./styles/globals.css";

function Private({ children }) {
  const { isAuth } = useAuth();
  return isAuth ? children : <Navigate to="/login" replace/>;
}
function Public({ children }) {
  const { isAuth } = useAuth();
  return isAuth ? <Navigate to="/dashboard" replace/> : children;
}

function App() {
  return (
    <AuthProvider>
      <SettingsProvider>
        <ToastProvider>
          <BrowserRouter>
            <Routes>
              <Route path="/"          element={<Splash/>}/>
              <Route path="/login"     element={<Public><Login/></Public>}/>
              <Route path="/register"  element={<Public><Register/></Public>}/>
              <Route path="/dashboard" element={<Private><Dashboard/></Private>}/>
              <Route path="*"          element={<Navigate to="/" replace/>}/>
            </Routes>
          </BrowserRouter>
        </ToastProvider>
      </SettingsProvider>
    </AuthProvider>
  );
}
export default App;
