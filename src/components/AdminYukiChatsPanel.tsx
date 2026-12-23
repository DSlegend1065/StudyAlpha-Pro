import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  MessageSquare,
  Trash2,
  Search,
  RefreshCw,
  Loader2,
  User
} from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query
} from 'firebase/firestore';
import { db } from '../firebase/config';
import { useStudy } from '../context/StudyContext';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';

interface AdminYukiChatsPanelProps {
  soundEnabled: boolean;
  hapticsEnabled: boolean;
  showToast: (msg: string, type?: 'info' | 'success' | 'error' | 'theme') => void;
}

interface YukiChatLogRecord {
  id: string;
  userName: string;
  userEmail: string;
  title: string;
  subject: string;
  mode: string;
  messageCount: number;
  lastMessagePreview?: string;
  updatedAtLabel: string;
}

export const AdminYukiChatsPanel: React.FC<AdminYukiChatsPanelProps> = ({
  soundEnabled,
  hapticsEnabled,
  showToast
}) => {
  const { authUser } = useStudy();
  const [searchQuery, setSearchQuery] = useState('');
  const [chats, setChats] = useState<YukiChatLogRecord[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  const loadChats = useCallback(async () => {
    if (!authUser) {
      setChats([]);
      return;
    }
    setIsLoading(true);
    try {
      const q = query(
        collection(db, 'yukiChats'),
        orderBy('updatedAt', 'desc'),
        limit(50)
      );
      const snap = await getDocs(q);
      const records: YukiChatLogRecord[] = snap.docs.map((d) => {
        const data = d.data() as Record<string, any>;
        let updatedAtLabel = 'Recently';
        try {
          if (data.updatedAt?.toDate) {
            updatedAtLabel = data.updatedAt.toDate().toLocaleString();
          } else if (typeof data.updatedAt === 'string') {
            updatedAtLabel = new Date(data.updatedAt).toLocaleString();
          }
        } catch {}
        return {
          id: d.id,
          userName: String(data.userName || 'Student'),
          userEmail: String(data.userEmail || ''),
          title: String(data.title || 'Yuki Chat Session'),
          subject: String(data.subject || 'General'),
          mode: String(data.mode || 'solve'),
          messageCount: Number(data.messageCount || 0),
          lastMessagePreview: data.lastMessagePreview
            ? String(data.lastMessagePreview)
            : undefined,
          updatedAtLabel
        };
      });
      setChats(records);
    } catch {
      setChats([]);
    } finally {
      setIsLoading(false);
    }
  }, [authUser]);

  useEffect(() => {
    void loadChats();
  }, [loadChats]);

  const handleDeleteChat = async (id: string) => {
    playSound('click', soundEnabled);
    triggerHaptic('medium', hapticsEnabled);
    try {
      await deleteDoc(doc(db, 'yukiChats', id));
      setChats((prev) => prev.filter((c) => c.id !== id));
      showToast('Chat record deleted.', 'success');
    } catch {
      showToast('Unable to delete chat record from cloud.', 'error');
    }
  };

  const filteredChats = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return chats;
    return chats.filter(
      (c) =>
        c.userName.toLowerCase().includes(q) ||
        c.title.toLowerCase().includes(q) ||
        c.subject.toLowerCase().includes(q) ||
        (c.lastMessagePreview || '').toLowerCase().includes(q)
    );
  }, [chats, searchQuery]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#0f172a] dark:text-slate-50 flex items-center gap-2">
            <MessageSquare className="w-5 h-5 text-sky-600 dark:text-sky-400" />
            <span>AI Yuki Chat History &amp; Logs</span>
          </h2>
          <p className="text-sm text-[#475569] dark:text-slate-300">
            Live student interactions synced from Yuki AI assistant.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            playSound('click', soundEnabled);
            void loadChats();
          }}
          disabled={isLoading}
          className="flex items-center gap-2 px-4 py-2 bg-white/80 hover:bg-white dark:bg-white/[0.07] dark:hover:bg-white/[0.14] border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 font-semibold text-xs rounded-xl transition cursor-pointer disabled:opacity-50"
        >
          {isLoading ? (
            <Loader2 className="w-4 h-4 animate-spin text-sky-600 dark:text-sky-400" />
          ) : (
            <RefreshCw className="w-4 h-4 text-sky-600 dark:text-sky-400" />
          )}
          <span>Refresh Logs</span>
        </button>
      </div>

      <div className="relative">
        <Search className="absolute left-3.5 top-3.5 w-4 h-4 text-slate-400 dark:text-slate-500" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search student name, topic, or message preview..."
          className="w-full pl-10 pr-4 py-2.5 bg-white/85 dark:bg-slate-900 border border-slate-200 dark:border-white/[0.14] rounded-xl text-sm text-[#0f172a] dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500/35 transition"
        />
      </div>

      <div className="space-y-3">
        {isLoading ? (
          <div className="text-center py-12 text-slate-500 dark:text-slate-400 text-sm flex items-center justify-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-sky-600 dark:text-sky-400" />
            <span>Loading chat sessions...</span>
          </div>
        ) : filteredChats.length === 0 ? (
          <div className="text-center py-12 text-slate-500 dark:text-slate-400 text-sm rounded-2xl bg-white/60 dark:bg-slate-900/55 border border-dashed border-slate-200 dark:border-white/[0.12]">
            {authUser
              ? 'No AI Yuki chat records found yet.'
              : 'No local chat logs cached. Cloud chat logs load automatically when signed in.'}
          </div>
        ) : (
          filteredChats.map((chat) => (
            <div
              key={chat.id}
              className="p-4 bg-white/80 dark:bg-slate-900/65 border border-slate-200 dark:border-white/[0.1] rounded-xl flex items-start justify-between gap-3"
            >
              <div className="flex items-start gap-3 min-w-0">
                <div className="p-2.5 rounded-xl bg-sky-50 dark:bg-sky-500/15 text-sky-600 dark:text-sky-400 border border-sky-200 dark:border-sky-400/30 shrink-0">
                  <User className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-[#0f172a] dark:text-slate-100 text-sm">
                      {chat.userName}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-white/[0.08] text-slate-600 dark:text-slate-300 text-[11px] font-semibold">
                      {chat.subject}
                    </span>
                    <span className="text-xs text-slate-400 dark:text-slate-400">{chat.updatedAtLabel}</span>
                  </div>
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-200 mt-1 truncate">
                    {chat.title} ({chat.messageCount} msgs)
                  </p>
                  {chat.lastMessagePreview && (
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 line-clamp-2">
                      {chat.lastMessagePreview}
                    </p>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => void handleDeleteChat(chat.id)}
                className="p-2 rounded-lg text-slate-400 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-500/15 transition cursor-pointer shrink-0"
                title="Delete record"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
};