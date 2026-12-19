export function formatInrFromPaise(paise: number | null | undefined): string {
  if (paise === null || paise === undefined) return '—';
  const rupees = paise / 100;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: rupees % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(rupees);
}

export function formatDateTimeIst(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(d);
}

export function formatDateOnly(iso: string | null | undefined): string {
  if (!iso) return '—';
  const base = iso.slice(0, 10);
  const d = new Date(`${base}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'UTC',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(d);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function routeShortLabel(route: string): string {
  switch (route) {
    case 'ROUTE_A_MHA_NCRP':
      return 'Police / NCRP-CFCFRMS hold';
    case 'ROUTE_B_RBI_DEBIT_HOLD':
      return 'Bank-initiated debit hold (RBI 2026)';
    default:
      return 'Unknown / needs verification';
  }
}

export function caseStatusLabel(status: string): string {
  switch (status) {
    case 'INTAKE':
      return 'Notice intake';
    case 'REVIEWING':
      return 'Under review';
    case 'GATHERING_EVIDENCE':
      return 'Gathering evidence';
    case 'READY_FOR_REVIEW':
      return 'Ready for merchant review';
    case 'ARCHIVED':
      return 'Archived';
    default:
      return status.replace(/_/g, ' ');
  }
}

export function actionLabel(action: string): string {
  const map: Record<string, string> = {
    demo_seeded: 'Demo ledger seeded',
    demo_reset: 'Demo data reset',
    simulated_payment_created: 'Simulated incoming payment added',
    note_added: 'Merchant note added',
    note_updated: 'Merchant note updated',
    note_deleted: 'Merchant note deleted',
    manual_flag_updated: 'Manual documentation flag updated',
    document_uploaded: 'Supporting document attached',
    document_deleted: 'Document removed',
    notice_intake_created: 'Hold notice received for review',
    document_analyzed: 'Document fields analyzed',
    classification_confirmed: 'Process classification confirmed',
    extraction_reviewed: 'Extracted fields reviewed',
    payment_match_confirmed: 'Payment match confirmed',
    payment_match_rejected: 'Candidate match rejected',
    case_updated: 'Case details updated',
    report_generated: 'Evidence pack PDF generated',
    consent_updated: 'External AI consent updated',
    case_deleted: 'Case deleted',
  };
  return map[action] || action.replace(/_/g, ' ');
}

export function formatFlagCode(code: string): string {
  const map: Record<string, string> = {
    AMOUNT_ABOVE_P95: 'Amount above 60-day 95th percentile',
    AMOUNT_ABOVE_DEMO_BASELINE: 'Amount above demo baseline',
    OUTSIDE_OPERATING_HOURS: 'Outside operating hours',
    REPEATED_PAYER_SHORT_WINDOW: 'Repeated payer in short window',
    REPEATED_AMOUNT_SHORT_WINDOW: 'Repeated identical amount',
    MANUAL_MARK: 'Manually marked for documentation',
  };
  return map[code] || code.replace(/_/g, ' ').toLowerCase();
}

export function formatAttentionDetail(detail: string): string {
  // Humanize backend timeline status strings without touching backend contracts
  return detail.replace(
    /Status:\s*([A-Z_]+)\s*—\s*Target date:\s*(\d{4}-\d{2}-\d{2})\./,
    (_m, status: string, iso: string) => {
      const clean = status.charAt(0) + status.slice(1).toLowerCase().replace(/_/g, ' ');
      return `${clean} — target ${formatDateOnly(iso)}.`;
    }
  );
}
