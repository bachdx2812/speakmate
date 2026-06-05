import { useEffect, useState, useCallback } from "react";
import "./Toast.css";

export type ToastKind = "error" | "success" | "info";

export interface ToastMessage {
  id: number;
  kind: ToastKind;
  text: string;
}

interface ToastProps {
  messages: ToastMessage[];
  onDismiss: (id: number) => void;
}

export function Toast({ messages, onDismiss }: ToastProps) {
  return (
    <div className="toast-container" aria-live="polite">
      {messages.map((msg) => (
        <ToastItem key={msg.id} msg={msg} onDismiss={onDismiss} />
      ))}
    </div>
  );
}

function ToastItem({
  msg,
  onDismiss,
}: {
  msg: ToastMessage;
  onDismiss: (id: number) => void;
}) {
  useEffect(() => {
    const timer = setTimeout(() => onDismiss(msg.id), 4000);
    return () => clearTimeout(timer);
  }, [msg.id, onDismiss]);

  return (
    <div className={`toast toast--${msg.kind}`} role="alert">
      <span className="toast-text">{msg.text}</span>
      <button
        className="toast-close"
        onClick={() => onDismiss(msg.id)}
        aria-label="Dismiss"
      >
        ✕
      </button>
    </div>
  );
}

// Hook for managing toasts — co-located with the Toast component
let nextId = 1;

export function useToast() {
  const [messages, setMessages] = useState<ToastMessage[]>([]);

  const push = useCallback((kind: ToastKind, text: string) => {
    const id = nextId++;
    setMessages((prev) => [...prev, { id, kind, text }]);
  }, []);

  const dismiss = useCallback((id: number) => {
    setMessages((prev) => prev.filter((m) => m.id !== id));
  }, []);

  return { messages, push, dismiss };
}
