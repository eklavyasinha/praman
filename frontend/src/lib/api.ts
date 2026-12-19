import type {
  AppSettings,
  AuditEntry,
  CaseDetail,
  CaseSummary,
  DocumentRecord,
  NeedsAttentionResponse,
  NoteRecord,
  OverviewResponse,
  PaginatedPayments,
  PaymentDetail,
  PaymentRecord,
  PublicConfig,
  ReportRecord,
  SampleDocInfo,
} from '../types/api';

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').trim().replace(/\/+$/, '');

export function apiUrl(path: string): string {
  return API_BASE ? `${API_BASE}${path}` : path;
}

class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(apiUrl(path), {
    ...options,
    headers: {
      ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      Accept: 'application/json',
      ...(options.headers || {}),
    },
  });

  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const errBody = await res.json();
      if (typeof errBody?.detail === 'string') {
        msg = errBody.detail;
      } else if (Array.isArray(errBody?.detail) && errBody.detail[0]?.msg) {
        msg = errBody.detail[0].msg;
      }
    } catch {
      // Keep status fallback message
    }
    throw new ApiError(msg, res.status);
  }

  return (await res.json()) as T;
}

export const api = {
  getConfig: () => request<PublicConfig>('/api/config'),
  getOverview: () => request<OverviewResponse>('/api/overview'),
  getNeedsAttention: () => request<NeedsAttentionResponse>('/api/needs-attention'),
  getSettings: () => request<AppSettings>('/api/settings'),
  updateSettings: (payload: Partial<Pick<AppSettings, 'ai_external_consent' | 'ai_consent_provider' | 'language'>>) =>
    request<AppSettings>('/api/settings', { method: 'PUT', body: JSON.stringify(payload) }),
  resetDemo: () => request<{ status: string; message: string; payments_seeded: number }>('/api/demo/reset', { method: 'POST' }),
  getSampleDocs: () => request<{ samples: SampleDocInfo[] }>('/api/sample-docs'),
  getAuditLog: (limit = 40) => request<{ items: AuditEntry[] }>(`/api/audit-log?limit=${limit}`),

  // Payments
  getPayments: (params: {
    search?: string;
    flagged?: 'all' | 'flagged' | 'unflagged';
    date_from?: string;
    date_to?: string;
    page?: number;
    page_size?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params.search?.trim()) qs.set('search', params.search.trim());
    if (params.flagged && params.flagged !== 'all') qs.set('flagged', params.flagged);
    if (params.date_from) qs.set('date_from', params.date_from);
    if (params.date_to) qs.set('date_to', params.date_to);
    qs.set('page', String(params.page ?? 1));
    qs.set('page_size', String(params.page_size ?? 20));
    return request<PaginatedPayments>(`/api/payments?${qs.toString()}`);
  },
  getPaymentDetail: (id: string) => request<PaymentDetail>(`/api/payments/${encodeURIComponent(id)}`),
  simulatePayment: (payload: { amount_paise?: number } = {}) =>
    request<PaymentRecord>('/api/payments/simulate', { method: 'POST', body: JSON.stringify(payload) }),
  togglePaymentFlag: (id: string, manual_flag: boolean) =>
    request<PaymentRecord>(`/api/payments/${encodeURIComponent(id)}/flag`, {
      method: 'POST',
      body: JSON.stringify({ manual_flag }),
    }),
  createNote: (paymentId: string, payload: { text: string; chips: string[] }) =>
    request<NoteRecord>(`/api/payments/${encodeURIComponent(paymentId)}/notes`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deleteNote: (noteId: string) =>
    request<{ deleted: boolean; id: string }>(`/api/notes/${encodeURIComponent(noteId)}`, { method: 'DELETE' }),

  // Documents
  uploadPaymentDocument: (paymentId: string, file: File, kind: string) => {
    const form = new FormData();
    form.append('file', file);
    form.append('kind', kind);
    return request<DocumentRecord>(`/api/payments/${encodeURIComponent(paymentId)}/documents`, {
      method: 'POST',
      body: form,
    });
  },
  uploadCaseDocument: (caseId: string, file: File, kind: string) => {
    const form = new FormData();
    form.append('file', file);
    form.append('kind', kind);
    return request<DocumentRecord>(`/api/cases/${encodeURIComponent(caseId)}/documents`, {
      method: 'POST',
      body: form,
    });
  },
  deleteDocument: (docId: string) =>
    request<{ deleted: boolean; id: string }>(`/api/documents/${encodeURIComponent(docId)}`, { method: 'DELETE' }),
  documentDownloadUrl: (docId: string, inline = false) =>
    apiUrl(`/api/documents/${encodeURIComponent(docId)}/download${inline ? '?inline=1' : ''}`),
  sampleDocDownloadUrl: (sampleId: string, inline = true) =>
    apiUrl(`/api/sample-docs/${encodeURIComponent(sampleId)}/download${inline ? '?inline=1' : '?inline=0'}`),

  // Cases
  getCases: () => request<{ items: CaseSummary[] }>('/api/cases'),
  getCaseDetail: (id: string) => request<CaseDetail>(`/api/cases/${encodeURIComponent(id)}`),
  intakeSampleNotice: (sample_id: string) =>
    request<CaseDetail>('/api/cases/intake/sample', { method: 'POST', body: JSON.stringify({ sample_id }) }),
  intakeUploadNotice: (file: File) => {
    const form = new FormData();
    form.append('file', file);
    return request<CaseDetail>('/api/cases/intake/upload', { method: 'POST', body: form });
  },
  classifyCase: (caseId: string, route: 'ROUTE_A_MHA_NCRP' | 'ROUTE_B_RBI_DEBIT_HOLD' | 'UNKNOWN', confirm = true) =>
    request<CaseDetail>(`/api/cases/${encodeURIComponent(caseId)}/classify`, {
      method: 'POST',
      body: JSON.stringify({ route, confirm }),
    }),
  analyzeCase: (caseId: string, use_external_ai: boolean) =>
    request<{ extraction: unknown; case_detail: CaseDetail }>(`/api/cases/${encodeURIComponent(caseId)}/analyze`, {
      method: 'POST',
      body: JSON.stringify({ use_external_ai }),
    }),
  saveExtractionReview: (
    caseId: string,
    payload: { document_id: string; reviewed_fields: Record<string, string>; mark_reviewed: boolean }
  ) =>
    request<CaseDetail>(`/api/cases/${encodeURIComponent(caseId)}/extraction`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  actOnMatch: (caseId: string, payment_id: string, action: 'confirm' | 'reject') =>
    request<CaseDetail>(`/api/cases/${encodeURIComponent(caseId)}/match`, {
      method: 'POST',
      body: JSON.stringify({ payment_id, action }),
    }),
  updateCase: (caseId: string, payload: Record<string, unknown>) =>
    request<CaseDetail>(`/api/cases/${encodeURIComponent(caseId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  toggleChecklistReviewed: (caseId: string, itemKey: string, reviewed: boolean) =>
    request<{ item_key: string; reviewed: boolean }>(
      `/api/cases/${encodeURIComponent(caseId)}/checklist/${encodeURIComponent(itemKey)}`,
      { method: 'POST', body: JSON.stringify({ reviewed }) }
    ),
  deleteCase: (caseId: string) =>
    request<{ deleted: boolean; id: string }>(`/api/cases/${encodeURIComponent(caseId)}`, { method: 'DELETE' }),
  generateReport: (caseId: string) =>
    request<ReportRecord>(`/api/cases/${encodeURIComponent(caseId)}/reports`, { method: 'POST' }),
  reportDownloadUrl: (reportId: string, inline = false) =>
    apiUrl(`/api/reports/${encodeURIComponent(reportId)}/download${inline ? '?inline=1' : ''}`),
};
