import { useQuery } from '@tanstack/react-query';
import type { Reaction } from './community';

export interface ChatMessage {
  id: number;
  user_email: string;
  user_name: string | null;
  content: string;
  created_at: string;
  reactions?: Reaction[];
}

const SEEN_KEY = 'midounu:chat-seen';

/** Community messages. Each screen polls at its own pace; they share one cache. */
export function useChatMessages(refetchInterval: number) {
  return useQuery({
    queryKey: ['chat'],
    queryFn: async () => (await fetch('/api/chat')).json() as Promise<ChatMessage[]>,
    refetchInterval,
  });
}

/** Messages from other people that arrived after the last one seen. */
export function unreadCount(messages: ChatMessage[] | undefined, seenId: number, myId: string): number {
  return (messages ?? []).filter((m) => m.id > seenId && m.user_email !== myId).length;
}

export function lastSeenChatId(): number {
  try {
    return Number(localStorage.getItem(SEEN_KEY)) || 0;
  } catch {
    return 0;
  }
}

export function markChatSeen(messages: ChatMessage[] | undefined): void {
  if (!messages?.length) return;
  const top = Math.max(...messages.map((m) => m.id));
  if (top <= lastSeenChatId()) return;
  try {
    localStorage.setItem(SEEN_KEY, String(top));
    window.dispatchEvent(new Event('midounu:chat-seen'));
  } catch {
    /* private mode: the dot simply stays */
  }
}
