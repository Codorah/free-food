import { useMutation, useQueryClient, type QueryKey } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { NEED_ACCOUNT, friendlyError, request } from './api';
import { toggleReaction, type Reaction, type TargetType } from './community';

/** Where the messages live in the cache: the community chat, or one event's comments. */
export type Scope = { kind: 'chat' } | { kind: 'event'; eventId: number };
const keyOf = (s: Scope): QueryKey => (s.kind === 'chat' ? ['chat'] : ['event', s.eventId]);
const post = (body: unknown): RequestInit => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

type WithReactions = { id: number; reactions?: Reaction[] };
const bump = (list: WithReactions[], id: number, emoji: string) => list.map((m) => (m.id === id ? { ...m, reactions: toggleReaction(m.reactions ?? [], emoji) } : m));

/** Touch an emoji: shown at once, then confirmed by the server (or put back on error). */
export function useReact(scope: Scope) {
  const qc = useQueryClient();
  const key = keyOf(scope);
  const type = scope.kind === 'chat' ? 'chat' : 'comment';
  return useMutation({
    mutationFn: ({ id, emoji }: { id: number; emoji: string }) => request('/api/reactions', post({ target_type: type, target_id: id, emoji })),
    onMutate: async ({ id, emoji }) => {
      await qc.cancelQueries({ queryKey: key });
      const before = qc.getQueryData(key);
      qc.setQueryData(key, (old: unknown) => {
        if (Array.isArray(old)) return bump(old, id, emoji);
        if (old && typeof old === 'object' && Array.isArray((old as { comments?: unknown }).comments)) {
          return { ...old, comments: bump((old as { comments: WithReactions[] }).comments, id, emoji) };
        }
        return old;
      });
      return { before };
    },
    onError: (err, _v, ctx) => {
      qc.setQueryData(key, ctx?.before);
      if (err.message !== NEED_ACCOUNT) toast.error(err.message || "Ça n'a pas marché, réessaie.");
    },
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
  });
}

export function useReport() {
  return useMutation({
    mutationFn: ({ type, id, reason }: { type: TargetType; id: number; reason: string }) => request('/api/reports', post({ target_type: type, target_id: id, reason })),
    onSuccess: () => toast.success("Merci, c'est signalé. L'équipe va regarder."),
    onError: (err) => err.message !== NEED_ACCOUNT && toast(err.message),
  });
}

export function useDeleteMessage(scope: Scope) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => request(scope.kind === 'chat' ? `/api/chat/${id}` : `/api/comments/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast.success('Message supprimé');
      void qc.invalidateQueries({ queryKey: keyOf(scope) });
    },
    onError: (err) => err.message !== NEED_ACCOUNT && toast.error(friendlyError(err, "Le message n'a pas pu être supprimé, réessaie.")),
  });
}
