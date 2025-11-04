'use client';

import { useState } from 'react';
import { useChat } from '@ai-sdk/react';

export default function ChatAIPage() {
  const { messages, sendMessage, status } = useChat();
  const [input, setInput] = useState('');

  function renderText(message: any) {
    try {
      return (message.parts || [])
        .filter((p: any) => p.type === 'text')
        .map((p: any) => p.text)
        .join('');
    } catch {
      return '';
    }
  }

  return (
    <div style={{ display: 'grid', gridTemplateRows: '1fr auto', height: '100vh' }}>
      <div style={{ padding: 16, overflowY: 'auto' }}>
        {messages.map((m) => (
          <div key={m.id} style={{ margin: '8px 0' }}>
            <b>{m.role}:</b> {renderText(m)}
          </div>
        ))}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const text = input.trim();
          if (!text) return;
          sendMessage({ text });
          setInput('');
        }}
        style={{ display: 'flex', gap: 8, padding: 16, borderTop: '1px solid #eee' }}
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask for places or anything…"
          style={{ flex: 1 }}
        />
        <button type="submit" disabled={status !== 'ready'}>
          {status !== 'ready' ? 'Working…' : 'Send'}
        </button>
      </form>
    </div>
  );
}


