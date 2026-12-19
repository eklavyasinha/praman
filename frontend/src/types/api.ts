export interface Merchant {
  id: string;
  business_name: string;
  business_category: string;
  created_at?: string;
}

export interface ProcedureInfo {
  route: string;
  process_name: string;
  applicable_entity: string;
  effective_date: string | null;
  source_title: string;
  source_url: string;
  supporting_reference_url?: string;
  relevant_section: string;
  last_verified_date: string;
  verification_status: string;
  version_caution: string;
  applicability_conditions: string[];
  general_steps: string[];
  disclaimer: string;
}

export interface PublicConfig {
  merchant: Merchant | null;
  demo_mode: boolean;
  demo_label: string;
  prototype_disclosure: string;
  legal_disclaimer: string;
  note_chips: string[];
  flagging_config: {
    version: string;
    label: string;
    rolling_history_days: number;
    min_history_for_percentile: number;
    percentile: number;
    insufficient_history_demo_amount_paise: number;
    operating_hours_start_hour_ist: number;
    operating_hours_end_hour_ist: number;
  };
  flag_reason_descriptions: Record<string, string>;
  procedures: Record<string, ProcedureInfo>;
  upload_limits: {
    max_bytes: number;
    max_mb: number;
    max_files_per_record: number;
    allowed_types: string[];
    allowed_extensions: string[];
  };
  ai: {
    configured: boolean;
    provider: string;
    provider_label: string;
    external_consent: boolean;
    consent_provider: string | null;
    consent_updated_at: string | null;
  };
  language: 'en' | 'hi';
  storage_note: string;
}

export interface FlagReason {
  code: string;
  description: string;
  details: Record<string, unknown>;
}

export interface NoteRecord {
  id: string;
  payment_id?: string;
  text: string;
  chips: string[];
  is_late: boolean;
  created_at: string;
}

export interface DocumentRecord {
  id: string;
  payment_id: string | null;
  case_id: string | null;
  kind: string;
  original_name: string;
  mime: string;
  size: number;
  sha256: string;
  is_sample: boolean;
  uploaded_at: string;
}

export interface PaymentRecord {
  id: string;
  merchant_id?: string;
  upi_ref: string;
  amount_paise: number;
  amount_inr?: number;
  paid_at: string;
  payer_hint_masked: string;
  payment_status: string;
  flagged: boolean;
  manual_flag?: boolean;
  flag_reasons: FlagReason[];
  source: string;
  created_at?: string;
  note_count?: number;
  doc_count?: number;
  case_count?: number;
  latest_note?: NoteRecord | null;
  simulated_notice?: string;
}

export interface PaginatedPayments {
  items: PaymentRecord[];
  page: number;
  page_size: number;
  total: number;
  total_pages: number;
}

export interface ChecklistItem {
  key: string;
  label: string;
  present: boolean;
  applicable: boolean;
  reviewed: boolean;
  detail: string;
}

export interface EvidenceChecklist {
  items: ChecklistItem[];
  present_count: number;
  total_count: number;
  summary_label: string;
  disclaimer: string;
}

export interface AuditEntry {
  id: string;
  entity_type: string;
  entity_id: string;
  action: string;
  details: Record<string, unknown>;
  created_at: string;
}

export interface CaseSummary {
  id: string;
  merchant_id: string;
  route: string;
  suggested_route: string;
  classification_confirmed: boolean;
  classification_confidence: string;
  classification_phrases: string[];
  classification_reason: string;
  notice_document_id: string | null;
  holding_entity: string | null;
  hold_date: string | null;
  notice_date: string | null;
  explanation_submitted_date: string | null;
  police_reference_date: string | null;
  grievance_submitted_date: string | null;
  rbi_early_adopted: 'yes' | 'no' | 'unknown';
  edd_satisfied: 'yes' | 'no' | 'unknown';
  continuation_direction_received: 'yes' | 'no' | 'unknown';
  disputed_amount_paise: number | null;
  notice_reference: string | null;
  payment_id: string | null;
  match_status: string;
  rejected_payment_ids: string[];
  checklist_overrides: Record<string, boolean>;
  delivery_applicable: boolean;
  status: string;
  created_at: string;
  updated_at: string;
  checklist_summary?: string;
  payment_upi_ref?: string | null;
  payment_amount_paise?: number | null;
}

export interface ExtractedField {
  value: string;
  confidence: number;
  source_ref: string;
}

export interface ExtractionRecord {
  id: string;
  document_id: string;
  provider: string;
  is_sample_analysis: boolean;
  fields: Record<string, ExtractedField>;
  confidence: Record<string, number>;
  reviewed_fields: Record<string, string>;
  reviewed: boolean;
  warnings: string[];
  created_at: string;
  updated_at: string;
}

export interface MatchCandidate {
  payment: {
    id: string;
    upi_ref: string;
    amount_paise: number;
    paid_at: string;
    payer_hint_masked: string;
    payment_status: string;
    flagged: number | boolean;
  };
  match_type: 'EXACT_UPI_REF' | 'EXACT_TXN_REF' | 'POSSIBLE_AMOUNT_24H';
  match_rank: number;
  explanation: string;
  is_currently_linked: boolean;
}

export interface MismatchRecord {
  kind: string;
  title: string;
  expected_value: string;
  found_value: string;
  expected_source: string;
  found_source: string;
}

export interface TimelineMilestone {
  event_type: string;
  label: string;
  due_at: string | null;
  done_at: string | null;
  status: 'DONE' | 'PASSED' | 'TODAY' | 'APPROACHING' | 'UPCOMING' | 'UNCALCULABLE' | 'BLOCKED';
  conditional: boolean;
  provision_key: string;
  source_note: string;
  source_url: string;
}

export interface TimelineResult {
  route: string;
  process_name: string;
  verification_status: string;
  effective_date: string | null;
  source_title: string;
  source_url: string;
  supporting_reference_url?: string;
  relevant_section: string;
  last_verified_date: string;
  applicability_conditions: string[];
  general_steps: string[];
  rbi_early_adopted: string | null;
  reference_notice_date: string | null;
  milestones: TimelineMilestone[];
  warnings: string[];
  disclaimer: string;
}

export interface ReportRecord {
  id: string;
  case_id: string;
  file_reference: string;
  generated_at: string;
  sha256: string;
  size: number;
}

export interface CaseDetail {
  case: CaseSummary;
  linked_payment: PaymentRecord | null;
  linked_notes: NoteRecord[];
  documents: DocumentRecord[];
  extractions: ExtractionRecord[];
  match_candidates: MatchCandidate[];
  mismatches: MismatchRecord[];
  checklist: EvidenceChecklist;
  timeline: TimelineResult;
  reports: ReportRecord[];
  activity: AuditEntry[];
}

export interface PaymentDetail {
  payment: PaymentRecord;
  notes: NoteRecord[];
  documents: DocumentRecord[];
  related_cases: Array<{
    id: string;
    route: string;
    status: string;
    holding_entity: string | null;
    notice_reference: string | null;
    disputed_amount_paise: number | null;
    match_status: string;
    updated_at: string;
  }>;
  checklist: EvidenceChecklist;
  activity: AuditEntry[];
}

export interface AttentionItem {
  id: string;
  priority: 'HIGH' | 'MEDIUM' | 'NORMAL';
  category: string;
  title: string;
  detail: string;
  target_url: string;
  action_label: string;
}

export interface NeedsAttentionResponse {
  items: AttentionItem[];
  counts: {
    total: number;
    high: number;
    medium: number;
    normal: number;
  };
}

export interface OverviewResponse {
  merchant: Merchant;
  metrics: {
    total_payments: number;
    flagged_payments: number;
    flagged_needing_note: number;
    total_volume_paise: number;
    open_cases: number;
    prepared_reports: number;
    attention_count: number;
  };
  recent_payments: PaymentRecord[];
  recent_cases: Array<{
    id: string;
    route: string;
    status: string;
    holding_entity: string | null;
    notice_reference: string | null;
    disputed_amount_paise: number | null;
    payment_id: string | null;
    updated_at: string;
  }>;
  recent_activity: AuditEntry[];
  attention_preview: AttentionItem[];
}

export interface SampleDocInfo {
  sample_id: string;
  kind: 'notice' | 'invoice';
  title: string;
  filename: string;
  mime: string;
  size: number;
  sha256: string;
  description: string;
}

export interface AppSettings {
  ai_external_consent: boolean;
  ai_consent_provider: string | null;
  ai_consent_updated_at: string | null;
  language: 'en' | 'hi';
  ai_configured: boolean;
  ai_provider?: string;
  ai_provider_label: string;
}
