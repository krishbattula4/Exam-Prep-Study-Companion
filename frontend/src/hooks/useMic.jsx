// useMic.js — Web Speech API hook for speech-to-text
// Returns { listening, supported, start, stop, transcript }
import { useState, useCallback, useRef, useEffect } from "react";

const SpeechRecognition =
  window.SpeechRecognition || window.webkitSpeechRecognition || null;

export default function useMic({ onResult, onError }) {
  const [listening,  setListening]  = useState(false);
  const [supported]                 = useState(!!SpeechRecognition);
  const recogRef = useRef(null);

  // Clean up on unmount
  useEffect(() => () => recogRef.current?.abort(), []);

  const start = useCallback(() => {
    if (!SpeechRecognition || listening) return;

    const r = new SpeechRecognition();
    r.lang           = "en-US";
    r.interimResults = true;
    r.maxAlternatives= 1;
    r.continuous     = false;

    r.onstart  = () => setListening(true);
    r.onend    = () => setListening(false);
    r.onerror  = e  => { setListening(false); onError?.(e.error); };

    r.onresult = e => {
      const last  = e.results[e.results.length - 1];
      const text  = last[0].transcript;
      const final = last.isFinal;
      onResult?.(text, final);
    };

    recogRef.current = r;
    r.start();
  }, [listening, onResult, onError]);

  const stop = useCallback(() => {
    recogRef.current?.stop();
    setListening(false);
  }, []);

  return { listening, supported, start, stop };
}
