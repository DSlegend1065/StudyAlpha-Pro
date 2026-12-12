import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Loader2,
  MessageSquare,
  RefreshCw,
  Search,
  ShieldAlert,
  Trash2,
  User as UserIcon,
  Image as ImageIcon
} from 'lucide-react';
import { useStudy } from '../context/StudyContext';
import { GoogleSignInButton } from './GoogleSignInButton';
import {
  deleteYukiChatAndMessages,
  fetchAllUsersYukiChatsForAdmin,
  fetchYukiChatMessages,
  type YukiChatRecord,
  type YukiMessageRecord
} from '../services/yukiChatService';

function formatRelativeTime(ms: number): string {
  try {
    return new Date(ms).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch {
    return '';
  }
}

export const AdminYukiChatsPanel: React.FC = () => {
  const { authUser, authLoading, signInWithGoogle, showToast } = useStudy();

  const [chats, setChats] = useState<YukiChatRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [permissionDenied, setPermissionDenied] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedUserId, setSelectedUserId] = useState<string>('ALL');
  const [selectedChat, setSelectedChat] = useState<YukiChatRecord | null>(null);
  const [messages, setMessages] = useState<YukiMessageRecord[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const loadAllChats = useCallback(async () => {
    setLoading(true);
    setErrorText(null);
    setPermissionDenied(false);
    try {
      const list = await fetchAllUsersYukiChatsForAdmin();
      setChats(list);
    } catch (err) {
      const msg = (err as Error)?.message || '';
      if (/permission|insufficient|auth/i.test(msg)) {
        setPermissionDenied(true);
      } else {
        setErrorText(msg || 'Could not load Yuki chats right now.');
      }
      setChats([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAllChats();
  }, [authUser?.uid, loadAllChats]);

  const openChatThread = async (chat: YukiChatRecord) => {
    setSelectedChat(chat);
    setLoadingMessages(true);
    try {
      const rows = await fetchYukiChatMessages(chat.id);
      setMessages(rows);
    } catch {
      setMessages([]);
      showToast('Could not load messages for this chat.', 'error');
    } finally {
      setLoadingMessages(false);
    }
  };

  const handleDeleteChat = async (chat: YukiChatRecord, e: React.MouseEvent) => {
    e.stopPropagation();
    setDeletingId(chat.id);
    try {
      await deleteYukiChatAndMessages(chat.id);
      setChats((prev) => prev.filter((c) => c.id !== chat.id));
      if (selectedChat?.id === chat.id) {
        setSelectedChat(null);
        setMessages([]);
      }
      showToast('User chat deleted.', 'success');
    } catch {
      showToast('Could not delete chat.', 'error');
    } finally {
      setDeletingId(null);
    }
  };

  const uniqueUsers = useMemo(() => {
    const map = new Map<string, { userId: string; userName: string; userEmail: string; count: number }>();
    for (const c of chats) {
      const existing = map.get(c.userId);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(c.userId, {
          userId: c.userId,
          userName: c.userName || 'Student',
          userEmail: c.userEmail || '',
          count: 1
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  }, [chats]);

  const filteredChats = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return chats.filter((c) => {
      if (selectedUserId !== 'ALL' && c.userId !== selectedUserId) return false;
      if (!q) return true;
      return (
        c.title.toLowerCase().includes(q) ||
        c.userName.toLowerCase().includes(q) ||
        c.userEmail.toLowerCase().includes(q) ||
        c.userId.toLowerCase().includes(q) ||
        (c.lastMessagePreview || '').toLowerCase().includes(q)
      );
    });
  }, [chats, searchQuery, selectedUserId]);

  return (
    <div className="space-y-5">
      <div className="rounded-[26px] solid-liquid-glass-card p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-4">
          <div>
            <h2 className="text-base sm:text-lg font-extrabold text-white flex items-center gap-2">
              <MessageSquare className="w-5 h-5 text-sky-400" />
              Ruuhhhhiiii User Chats (Admin Only)
            </h2>
            <p className="text-xs text-[#9AA3B8] font-medium mt-0.5">
              Users can only view their own private chats. Admins can inspect and moderate all user conversations here.
            </p>
          </div>

          <button
            type="button"
            onClick={() => void loadAllChats()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 px-3.5 py-2 text-xs font-semibold text-white transition cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        {permissionDenied ? (
          <div className="rounded-2xl bg-[#131418] border border-amber-400/25 p-6 text-center space-y-3 max-w-md mx-auto">
            <ShieldAlert className="w-8 h-8 text-amber-400 mx-auto" />
            <h3 className="text-sm font-bold text-white">Admin Google Authentication Required</h3>
            <p className="text-xs text-[#9AA3B8] leading-relaxed">
              Firestore locks global Yuki chat access to verified Admin Google accounts. Sign in with your Admin Google account to inspect user conversations.
            </p>
            <div className="pt-1 flex justify-center">
              <GoogleSignInButton
                onClick={() => void signInWithGoogle()}
                loading={authLoading}
                variant="dark"
                label="Sign in with Google"
              />
            </div>
          </div>
        ) : errorText ? (
          <div className="rounded-2xl bg-rose-500/10 border border-rose-400/25 p-4 text-xs text-rose-200">
            {errorText}
          </div>
        ) : (
          <>
            {/* Search & User Filter Bar */}
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#8E918F] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search by user name, email, UID, or message..."
                  className="w-full rounded-xl bg-[#131418] border border-white/[0.1] pl-10 pr-3.5 py-2.5 text-xs text-white placeholder-[#8E918F] focus:outline-none focus:border-sky-400"
                />
              </div>

              <select
                value={selectedUserId}
                onChange={(e) => setSelectedUserId(e.target.value)}
                className="rounded-xl bg-[#131418] border border-white/[0.1] px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-sky-400 sm:w-64"
              >
                <option value="ALL">All Users ({uniqueUsers.length})</option>
                {uniqueUsers.map((u) => (
                  <option key={u.userId} value={u.userId}>
                    {u.userName} ({u.count}) — {u.userEmail || u.userId.slice(0, 10)}
                  </option>
                ))}
              </select>
            </div>

            {/* Split Master-Detail Viewer */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 min-h-[420px]">
              {/* Left: User Chats List */}
              <div className="lg:col-span-5 rounded-2xl bg-[#131418] border border-white/[0.08] overflow-hidden flex flex-col max-h-[540px]">
                <div className="px-4 py-2.5 border-b border-white/[0.07] text-[11px] font-semibold text-[#9AA3B8] flex items-center justify-between">
                  <span>Conversations</span>
                  <span>{filteredChats.length} chats</span>
                </div>

                <div className="flex-1 overflow-y-auto divide-y divide-white/[0.06]">
                  {loading ? (
                    <div className="flex items-center justify-center py-12 text-[#9AA3B8] gap-2 text-xs">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Loading user chats...
                    </div>
                  ) : filteredChats.length === 0 ? (
                    <div className="p-8 text-center text-xs text-[#8E918F]">
                      No Yuki chats found yet.
                    </div>
                  ) : (
                    filteredChats.map((chat) => {
                      const isSelected = selectedChat?.id === chat.id;
                      return (
                        <div
                          key={chat.id}
                          onClick={() => void openChatThread(chat)}
                          className={`p-3.5 cursor-pointer transition flex items-start gap-3 ${
                            isSelected ? 'bg-sky-500/15' : 'hover:bg-white/[0.04]'
                          }`}
                        >
                          <div className="w-9 h-9 rounded-full overflow-hidden bg-white/10 shrink-0 flex items-center justify-center">
                            {chat.userPhotoURL ? (
                              <img
                                src={chat.userPhotoURL}
                                alt=""
                                className="w-full h-full object-cover"
                                referrerPolicy="no-referrer"
                              />
                            ) : (
                              <UserIcon className="w-4 h-4 text-[#9AA3B8]" />
                            )}
                          </div>

                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-bold text-white truncate">
                                {chat.userName}
                              </span>
                              <span className="text-[10px] text-[#8E918F] shrink-0">
                                {formatRelativeTime(chat.updatedAtMs)}
                              </span>
                            </div>
                            <p className="text-[11px] text-sky-300/90 truncate">{chat.userEmail}</p>
                            <p className="text-xs text-[#E3E3E3] font-medium truncate pt-0.5">
                              {chat.title}
                            </p>
                            {chat.lastMessagePreview && (
                              <p className="text-[11px] text-[#8E918F] line-clamp-1">
                                {chat.lastMessagePreview}
                              </p>
                            )}
                          </div>

                          <button
                            type="button"
                            onClick={(e) => void handleDeleteChat(chat, e)}
                            disabled={deletingId === chat.id}
                            title="Delete chat"
                            className="p-1.5 rounded-lg text-[#8E918F] hover:text-rose-300 hover:bg-rose-500/15 transition cursor-pointer shrink-0"
                          >
                            {deletingId === chat.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Trash2 className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Right: Full Conversation Inspector */}
              <div className="lg:col-span-7 rounded-2xl bg-[#131418] border border-white/[0.08] overflow-hidden flex flex-col max-h-[540px]">
                {!selectedChat ? (
                  <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-xs text-[#8E918F] gap-2">
                    <MessageSquare className="w-7 h-7 text-white/20" />
                    <p>Select any user chat on the left to read the full conversation.</p>
                  </div>
                ) : (
                  <>
                    <div className="px-4 py-3 border-b border-white/[0.07] bg-white/[0.02] flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-white truncate">{selectedChat.title}</p>
                        <p className="text-[11px] text-[#9AA3B8] truncate">
                          {selectedChat.userName} · {selectedChat.userEmail} · UID: {selectedChat.userId}
                        </p>
                      </div>
                      <span className="text-[11px] px-2.5 py-1 rounded-full bg-white/[0.07] text-[#C4C7C5] shrink-0">
                        {selectedChat.subject}
                      </span>
                    </div>

                    <div className="flex-1 overflow-y-auto p-4 space-y-3 select-text">
                      {loadingMessages ? (
                        <div className="flex items-center justify-center py-12 text-[#9AA3B8] gap-2 text-xs">
                          <Loader2 className="w-4 h-4 animate-spin" />
                          Loading messages...
                        </div>
                      ) : messages.length === 0 ? (
                        <p className="text-center text-xs text-[#8E918F] py-8">
                          No messages saved in this chat.
                        </p>
                      ) : (
                        messages.map((m) => {
                          const isUser = m.role === 'user';
                          return (
                            <div
                              key={m.id}
                              className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}
                            >
                              <div
                                className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed space-y-2 ${
                                  isUser
                                    ? 'bg-sky-500/20 border border-sky-400/25 text-white'
                                    : 'bg-[#1E1F24] border border-white/[0.08] text-[#E3E3E3]'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-3 text-[10px] text-[#9AA3B8]">
                                  <span className="font-semibold">
                                    {isUser ? selectedChat.userName : 'Ruuhhhhiiii'}
                                  </span>
                                  <span>{formatRelativeTime(m.createdAtMs)}</span>
                                </div>
                                <p className="whitespace-pre-wrap">{m.text}</p>
                                {m.generatedImageUrl && (
                                  <div className="pt-1 space-y-1">
                                    <div className="inline-flex items-center gap-1 text-[10px] text-violet-300">
                                      <ImageIcon className="w-3 h-3" />
                                      <span>Generated image: {m.generatedImagePrompt || 'Artwork'}</span>
                                    </div>
                                    <img
                                      src={m.generatedImageUrl}
                                      alt={m.generatedImagePrompt || 'Generated image'}
                                      className="max-h-48 rounded-xl border border-white/10"
                                    />
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
