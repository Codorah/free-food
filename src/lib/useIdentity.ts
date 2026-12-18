import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { request } from './api';
import type { DocType, IdentityStatus } from './identity';

export function useIdentity(enabled: boolean) {
  return useQuery({ queryKey: ['identity'], queryFn: () => request<IdentityStatus>('/api/identity'), enabled, staleTime: 30_000 });
}

export function useSubmitIdentity() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ docType, document, selfie }: { docType: DocType; document: Blob; selfie: Blob }) => {
      const form = new FormData();
      form.append('doc_type', docType);
      form.append('document', document, 'piece.jpg');
      form.append('selfie', selfie, 'selfie.jpg');
      return request<IdentityStatus>('/api/identity', { method: 'POST', body: form });
    },
    onSuccess: (status) => qc.setQueryData(['identity'], status),
  });
}
