'use client';

import { motion, AnimatePresence } from 'framer-motion';
import { ChatMessage } from '../types';

interface ChatMessagesProps {
  messages: ChatMessage[];
  isLoading?: boolean;
  messagesEndRef?: React.RefObject<HTMLDivElement | null>;
}

export function ChatMessages({ messages, isLoading, messagesEndRef }: ChatMessagesProps) {
  return (
    <div className="ds-messages">
      <AnimatePresence>
        {messages.map((msg) => (
          <motion.div
            key={msg.id}
            className={`ds-message ${msg.role}`}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3 }}
          >
            <div className="ds-avatar">
              {msg.role === 'user' ? 'U' : 'A'}
            </div>
            <div className="ds-bubble">
              <div className="ds-bubble-content">{msg.content}</div>
              <div className="ds-bubble-time">{msg.time}</div>
            </div>
          </motion.div>
        ))}
      </AnimatePresence>

      {isLoading && (
        <div className="ds-loading">
          <div className="ds-avatar" style={{ background: 'rgba(255,255,255,0.9)', border: '1px solid rgba(230,126,34,0.15)', color: '#e67e22' }}>A</div>
          <div className="ds-bubble" style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: '4px', alignItems: 'flex-start' }}>
            <div className="ds-bubble-content" style={{ padding: '12px 16px', borderRadius: '14px', background: '#fff', border: '1px solid rgba(230,126,34,0.1)', borderBottomLeftRadius: '4px', color: '#999', fontStyle: 'italic' }}>
              思考中...
            </div>
          </div>
        </div>
      )}

      <div ref={messagesEndRef} />
    </div>
  );
}
