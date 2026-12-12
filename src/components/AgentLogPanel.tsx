import { Bot, ChevronDown, ChevronUp, Sparkles } from 'lucide-react';
import { useState } from 'react';
import type { AgentFeedback } from '../types/companion';
import { formatTimeOfDay } from '../utils/formatTime';

export interface AgentLogPanelProps {
  entries: AgentFeedback[];
  agentMode: 'local-stub' | 'realtime';
}

export function AgentLogPanel({ entries, agentMode }: AgentLogPanelProps) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <section className="agent-log-card" aria-label="יומן תמר">
      <button
        type="button"
        className="agent-log-header"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
      >
        <div className="agent-log-title-group">
          <Bot size={18} aria-hidden="true" className="agent-log-icon" />
          <span className="agent-log-title">יומן תמר (סוכן AI בקרוב)</span>
          <span className="agent-log-count">{entries.length}</span>
        </div>

        <div className="agent-log-right">
          <span className="agent-mode-pill">
            {agentMode === 'realtime' ? 'מחובר חי' : 'מוכן לסוכן קולי'}
          </span>
          {isOpen ? (
            <ChevronUp size={18} aria-hidden="true" />
          ) : (
            <ChevronDown size={18} aria-hidden="true" />
          )}
        </div>
      </button>

      {isOpen && (
        <div className="agent-log-body">
          <p className="agent-architecture-note">
            <Sparkles size={14} aria-hidden="true" />
            <span>
              תמר פועלת כרגע במצב מקומי פרטי לחלוטין, ומחוברת דרך ממשק{' '}
              <code dir="ltr">CompanionAgentAdapter</code> המוכן לחיבור עתידי לסוכן קולי חי
              (Gemini Live / OpenAI Realtime / Pipecat).
            </span>
          </p>

          <ul className="agent-feed-list">
            {entries.map((entry) => (
              <li key={entry.id} className={`agent-feed-item kind-${entry.kind}`}>
                <span className="agent-feed-time tabular-clock" dir="ltr">
                  {formatTimeOfDay(entry.timestamp)}
                </span>
                <span className="agent-feed-msg">{entry.message}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
