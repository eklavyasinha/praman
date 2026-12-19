import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import App from '../App';

function renderAt(path: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

const mockConfig = {
  merchant: { id: 'mer_1', business_name: 'Sample Mobile Store', business_category: 'Mobile & Electronics Retail' },
  demo_mode: true,
  demo_label: 'Demo mode — sample data',
  prototype_disclosure: 'Independent concept prototype created as a portfolio project. Demo data only — not affiliated with any bank, payment app, NPCI, or government authority.',
  legal_disclaimer: 'Praman provides general documentation assistance, not legal advice.',
  note_chips: ['Phone', 'Accessory', 'Repair', 'Recharge', 'Other'],
  flagging_config: {
    version: '1.0.0',
    label: 'Worth a quick note',
    rolling_history_days: 60,
    min_history_for_percentile: 30,
    percentile: 95,
    insufficient_history_demo_amount_paise: 1500000,
    operating_hours_start_hour_ist: 10,
    operating_hours_end_hour_ist: 21,
  },
  flag_reason_descriptions: {},
  procedures: {},
  upload_limits: { max_bytes: 5242880, max_mb: 5, max_files_per_record: 5, allowed_types: ['application/pdf'], allowed_extensions: ['.pdf'] },
  ai: { configured: false, provider: 'none', provider_label: 'None', external_consent: false, consent_provider: null, consent_updated_at: null },
  language: 'en',
  storage_note: 'Local SQLite',
};

const mockPayments = {
  items: [
    {
      id: 'pay_demo_phone_01',
      upi_ref: 'UPI20261217904521',
      amount_paise: 2499900,
      paid_at: '2026-12-17T10:02:00Z',
      payer_hint_masked: 'ra•••••@okaxis',
      payment_status: 'COMPLETED',
      flagged: true,
      flag_reasons: [{ code: 'AMOUNT_ABOVE_P95', description: 'Amount is above this store rolling 60-day 95th percentile.', details: {} }],
      source: 'seeded_demo',
      note_count: 0,
      doc_count: 0,
      latest_note: null,
    },
  ],
  page: 1,
  page_size: 20,
  total: 1,
  total_pages: 1,
};

beforeEach(() => {
  vi.restoreAllMocks();
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.startsWith('/api/config')) return new Response(JSON.stringify(mockConfig), { status: 200 });
    if (url.startsWith('/api/needs-attention')) {
      return new Response(JSON.stringify({ items: [], counts: { total: 0, high: 0, medium: 0, normal: 0 } }), { status: 200 });
    }
    if (url.startsWith('/api/payments') && !init?.method) {
      return new Response(JSON.stringify(mockPayments), { status: 200 });
    }
    if (url.includes('/notes') && init?.method === 'POST') {
      return new Response(
        JSON.stringify({ id: 'note_1', text: 'NovaPhone 5G', chips: ['Phone'], is_late: true, created_at: '2026-12-19T08:00:00Z' }),
        { status: 201 }
      );
    }
    return new Response(JSON.stringify({ detail: 'Not mocked' }), { status: 404 });
  }));
});

describe('Praman frontend', () => {
  it('renders landing page with required headline and honest disclosure', async () => {
    renderAt('/');
    expect(await screen.findByRole('heading', { name: /Every payment deserves a clear record\./i })).toBeInTheDocument();
    expect(screen.getAllByText(/Independent concept prototype created as a portfolio project/i).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('link', { name: /Explore the dashboard/i }).length).toBeGreaterThan(0);
  });

  it('renders payments feed with Worth a quick note badge and opens quick note modal', async () => {
    const user = userEvent.setup();
    renderAt('/payments');

    expect((await screen.findAllByText('UPI20261217904521')).length).toBeGreaterThan(0);
    expect(screen.getAllByText('Worth a quick note').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Demo mode — sample data/i).length).toBeGreaterThan(0);

    const quickNoteButtons = screen.getAllByRole('button', { name: /^Quick note$/i });
    await user.click(quickNoteButtons[0]);

    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText(/Added later/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Phone' }));
    await user.type(screen.getByLabelText(/Optional note/i), 'NovaPhone 5G');
    await user.click(screen.getByRole('button', { name: /Save note/i }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('shows error state with retry button when payments request fails', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith('/api/config')) return new Response(JSON.stringify(mockConfig), { status: 200 });
      if (url.startsWith('/api/needs-attention')) {
        return new Response(JSON.stringify({ items: [], counts: { total: 0, high: 0, medium: 0, normal: 0 } }), { status: 200 });
      }
      return new Response(JSON.stringify({ detail: 'Backend offline' }), { status: 500 });
    }));

    renderAt('/payments');
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Retry request/i })).toBeInTheDocument();
  });

  it('switches calmly across staged Case Workspace tabs', async () => {
    const user = userEvent.setup();
    const mockCaseDetail = {
      case: {
        id: 'case_test_01',
        merchant_id: 'mer_1',
        route: 'ROUTE_A_MHA_NCRP',
        suggested_route: 'ROUTE_A_MHA_NCRP',
        classification_confirmed: true,
        classification_confidence: 'HIGH',
        classification_phrases: ['NCRP-CFCFRMS'],
        classification_reason: 'Matched NCRP phrases.',
        notice_document_id: 'doc_1',
        holding_entity: 'Sample Cyber Cell',
        hold_date: '2026-12-18',
        notice_date: '2026-12-19',
        explanation_submitted_date: null,
        police_reference_date: null,
        grievance_submitted_date: null,
        rbi_early_adopted: 'unknown',
        edd_satisfied: 'unknown',
        continuation_direction_received: 'unknown',
        disputed_amount_paise: 2499900,
        notice_reference: 'DEMO-NCRP-2026-0419',
        payment_id: 'pay_demo_phone_01',
        match_status: 'CONFIRMED',
        rejected_payment_ids: [],
        checklist_overrides: {},
        delivery_applicable: true,
        status: 'GATHERING_EVIDENCE',
        created_at: '2026-12-19T08:00:00Z',
        updated_at: '2026-12-19T08:00:00Z',
      },
      linked_payment: mockPayments.items[0],
      linked_notes: [],
      documents: [{ id: 'doc_1', payment_id: null, case_id: 'case_test_01', kind: 'notice', original_name: 'sample.pdf', mime: 'application/pdf', size: 3200, sha256: 'abc123def456', is_sample: true, uploaded_at: '2026-12-19T08:00:00Z' }],
      extractions: [{ id: 'ext_1', document_id: 'doc_1', provider: 'sample_prerecorded', is_sample_analysis: true, fields: {}, confidence: {}, reviewed_fields: {}, reviewed: true, warnings: ['Pre-recorded sample analysis — not processed by an AI model.'], created_at: '2026-12-19T08:00:00Z', updated_at: '2026-12-19T08:00:00Z' }],
      match_candidates: [],
      mismatches: [],
      checklist: { items: [{ key: 'payment_record', label: 'Payment record', present: true, applicable: true, reviewed: false, detail: 'Recorded.' }], present_count: 1, total_count: 6, summary_label: '1 of 6 items present', disclaimer: 'Documentation count only.' },
      timeline: { route: 'ROUTE_A_MHA_NCRP', process_name: 'MHA / I4C NCRP-CFCFRMS Grievance Process', verification_status: 'VERIFIED', effective_date: '2026-01-02', source_title: 'MHA SOP', source_url: 'https://cybercrime.gov.in/', relevant_section: 'Sec III', last_verified_date: '2026-12-19', applicability_conditions: [], general_steps: [], rbi_early_adopted: null, reference_notice_date: '2026-12-19', milestones: [], warnings: [], disclaimer: 'General info.' },
      reports: [],
      activity: [],
    };
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith('/api/config')) return new Response(JSON.stringify(mockConfig), { status: 200 });
      if (url.startsWith('/api/needs-attention')) return new Response(JSON.stringify({ items: [], counts: { total: 0, high: 0, medium: 0, normal: 0 } }), { status: 200 });
      if (url.startsWith('/api/cases/case_test_01')) return new Response(JSON.stringify(mockCaseDetail), { status: 200 });
      return new Response(JSON.stringify({ detail: 'Not mocked' }), { status: 404 });
    }));

    renderAt('/cases/case_test_01');
    expect(await screen.findByRole('tab', { name: /Notice & extraction/i })).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: /Match & mismatches/i }));
    expect(await screen.findByText(/Confirmed linked payment/i)).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: /Timeline/i }));
    expect(await screen.findByText(/MHA \/ I4C NCRP-CFCFRMS Grievance Process/i)).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: /Evidence pack PDF/i }));
    expect(await screen.findByText(/No evidence pack generated yet/i)).toBeInTheDocument();
  });
});
