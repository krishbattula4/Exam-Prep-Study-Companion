import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig({
  plugins: [react()],
  server: {
    port: 3000,
    proxy: {
      "/auth": "http://localhost:8000",
      "/documents": "http://localhost:8000",
      "/ask-stream": "http://localhost:8000",
      "/history": "http://localhost:8000",
      "/voice": "http://localhost:8000",
      "/stats": "http://localhost:8000",
      "/settings": "http://localhost:8000",
    }
  }
});
