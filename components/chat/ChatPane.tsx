'use client';

import { memo, useEffect, useMemo, useRef, useState } from 'react';
import styles from './ChatPane.module.css';
import { useChat } from '@ai-sdk/react';

type AnyMessage = any;

interface ChatPaneProps {
  onFeatureCollection: (payload: any) => void;
  className?: string;
}

function sanitizeAssistantText(text: string, role: string): string {
  if (!text || role !== 'assistant') return text;

  const geojsonStart = text.search(/[{\[]\s*"type"\s*:\s*"(Feature|FeatureCollection)"/i);
  if (geojsonStart < 0) return text;

  const trimmed = text.slice(0, geojsonStart).trim().replace(/[\s,:;]+$/, '');
  return trimmed ? `${trimmed}. (GeoJSON data loaded onto the map.)` : 'GeoJSON data loaded onto the map.';
}

function ChatPaneImpl({ onFeatureCollection, className }: ChatPaneProps) {
  const { messages, sendMessage, status } = useChat();
  const [input, setInput] = useState('');
  const chatBusy = status !== 'ready';

  const lastToolHashRef = useRef<string | null>(null);

  const latestToolResults = useMemo(() => {
    const collected: Array<{ featureCollection: any; messageId: string; partKey: string }> = [];

    for (let i = messages.length - 1; i >= 0; i--) {
      const message: AnyMessage = messages[i];
      if (message.role !== 'assistant') continue;

      const messageId = typeof message?.id === 'string' ? message.id : `assistant-${i}`;
      const parts: any[] = Array.isArray(message.parts) ? message.parts : [];
      for (let j = 0; j < parts.length; j++) {
        const part: any = parts[j];
        const isToolPart = typeof part?.type === 'string' && part.type.startsWith('tool-');
        const outputAvailable = part?.state === 'output-available' && part?.output;

        if (isToolPart && outputAvailable && part.output?.featureCollection) {
          const partKey = typeof part?.id === 'string' ? part.id : `${messageId}-part-${j}`;
          collected.push({
            featureCollection: part.output.featureCollection as any,
            messageId,
            partKey,
          });
        }
      }
      if (collected.length > 0) break;
    }

    return collected;
  }, [messages]);

  useEffect(() => {
    if (latestToolResults.length === 0) {
      if (lastToolHashRef.current !== null) {
        lastToolHashRef.current = null;
        onFeatureCollection(undefined);
      }
      return;
    }

    const parts = latestToolResults.map(({ partKey }) => partKey).join('|');
    if (lastToolHashRef.current === parts) return;
    lastToolHashRef.current = parts;

    onFeatureCollection(latestToolResults.map(({ featureCollection, messageId, partKey }) => ({
      featureCollection,
      messageId,
      partKey,
    })));
  }, [latestToolResults, onFeatureCollection]);

  const handleDownloadGeoJSON = (featureCollection: any, suggestedName?: string) => {
    try {
      const filenameBase = suggestedName
        ? suggestedName.replace(/[^a-z0-9-_]+/gi, '_').toLowerCase().slice(0, 40)
        : 'map_features';
      const blob = new Blob([JSON.stringify(featureCollection, null, 2)], {
        type: 'application/geo+json;charset=utf-8',
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${filenameBase || 'features'}.geojson`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch {
      // ignore download errors for now
    }
  };

  const extractTextFromMessage = (message: AnyMessage): string => {
    try {
      if (!Array.isArray(message?.parts)) return '';
      return message.parts
        .filter((part: any) => part?.type === 'text' && typeof part?.text === 'string')
        .map((part: any) => part.text)
        .join(' ')
        .trim();
    } catch {
      return '';
    }
  };

  const shouldShowAttachments = (message: AnyMessage, messageIndex: number): boolean => {
    if (message.role !== 'assistant') return false;
    if (!Array.isArray(message.parts)) return false;

    let priorUserMessage: AnyMessage | undefined;
    for (let i = messageIndex - 1; i >= 0; i--) {
      const candidate = messages[i];
      if (candidate?.role === 'user') {
        priorUserMessage = candidate;
        break;
      }
    }

    const normalized = (priorUserMessage ? extractTextFromMessage(priorUserMessage) : '').toLowerCase();
    if (!normalized) return false;
    const keywords = ['download', 'export', 'geojson', 'kml', 'file'];
    return keywords.some((keyword) => normalized.includes(keyword));
  };

  const containerClassName = className ? `${styles.chatPane} ${className}` : styles.chatPane;

  return (
    <div className={containerClassName}>
      <div className={styles.messageList}>
        {messages.map((message, index) => {
          const attachments = Array.isArray(message.parts)
            ? message.parts
                .filter((part: any) => {
                  const isTool = typeof part?.type === 'string' && part.type.startsWith('tool-');
                  const outputAvailable = part?.state === 'output-available' && part?.output;
                  return isTool && outputAvailable && part.output?.featureCollection;
                })
                .map((part: any, attachmentIndex: number) => {
                  const featureCollection = part.output.featureCollection;
                  const label = featureCollection?.features?.[0]?.properties?.display_name;
                  return (
                    <button
                      key={`attachment-${attachmentIndex}`}
                      type="button"
                      className={styles.attachmentButton}
                      onClick={() => handleDownloadGeoJSON(featureCollection, label)}
                    >
                      Download GeoJSON
                    </button>
                  );
                })
            : [];

          const showAttachments = attachments.length > 0 && shouldShowAttachments(message, index);

          return (
            <div
              key={message.id}
              className={`${styles.messageRow} ${
                message.role === 'user' ? styles.userRow : styles.assistantRow
              }`}
            >
              <div
                className={`${styles.messageBubble} ${
                  message.role === 'user' ? styles.userBubble : styles.assistantBubble
                }`}
              >
                <span className={styles.messageRole}>{message.role}</span>
                {Array.isArray(message.parts)
                  ? message.parts
                      .filter((part: any) => part?.type === 'text')
                      .map((part: any, textIndex: number) => (
                        <span key={textIndex} className={styles.messageText}>
                          {sanitizeAssistantText(part.text, message.role)}
                        </span>
                      ))
                  : null}

                {showAttachments ? <div className={styles.attachments}>{attachments}</div> : null}
              </div>
            </div>
          );
        })}
      </div>

      <form
        className={styles.composer}
        onSubmit={(event) => {
          event.preventDefault();
          const text = input.trim();
          if (!text || chatBusy) return;
          sendMessage({ text });
          setInput('');
        }}
      >
        <input
          className={styles.input}
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder="Ask for places… e.g., Parks in Bengaluru"
          disabled={chatBusy}
        />
        <button className={styles.submit} type="submit" disabled={chatBusy} aria-live="polite">
          {chatBusy ? (
            <span className={styles.submitContent}>
              <span className={styles.spinner} aria-hidden="true" />
              Working…
            </span>
          ) : (
            'Send'
          )}
        </button>
      </form>
    </div>
  );
}

const ChatPane = memo(ChatPaneImpl);

export default ChatPane;
