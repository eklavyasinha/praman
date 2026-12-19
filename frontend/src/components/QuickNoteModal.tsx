import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import { AlertCircle, Paperclip, X } from 'lucide-react';
import { api } from '../lib/api';
import { formatDateTimeIst, formatInrFromPaise } from '../lib/format';
import type { PaymentRecord } from '../types/api';

interface QuickNoteModalProps {
  payment: PaymentRecord | null;
  onClose: () => void;
  onSaved?: () => void;
}

export function QuickNoteModal({ payment, onClose, onSaved }: QuickNoteModalProps) {
  const queryClient = useQueryClient();
  const [selectedChips, setSelectedChips] = useState<string[]>([]);
  const [text, setText] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const { data: config } = useQuery({
    queryKey: ['public-config'],
    queryFn: api.getConfig,
    staleTime: 5 * 60 * 1000,
  });

  useEffect(() => {
    if (payment) {
      setSelectedChips([]);
      setText('');
      setFile(null);
      setErrorMsg(null);
    }
  }, [payment]);

  useEffect(() => {
    if (!payment) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [payment, onClose]);

  const chips = config?.note_chips ?? ['Phone', 'Accessory', 'Repair', 'Recharge', 'Other'];

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!payment) throw new Error('No payment selected.');
      if (selectedChips.length === 0 && !text.trim()) {
        throw new Error('Select at least one tag or write a short note.');
      }
      const note = await api.createNote(payment.id, { text: text.trim(), chips: selectedChips });
      if (file) {
        await api.uploadPaymentDocument(payment.id, file, 'invoice');
      }
      return note;
    },
    onSuccess: () => {
      if (payment) {
        queryClient.invalidateQueries({ queryKey: ['payments'] });
        queryClient.invalidateQueries({ queryKey: ['payment-detail', payment.id] });
        queryClient.invalidateQueries({ queryKey: ['overview'] });
        queryClient.invalidateQueries({ queryKey: ['needs-attention'] });
      }
      onSaved?.();
      onClose();
    },
    onError: (err: Error) => {
      setErrorMsg(err.message || 'Could not save note. Please retry.');
    },
  });

  const isOlderThan24h = payment
    ? Date.now() - new Date(payment.paid_at).getTime() > 24 * 60 * 60 * 1000
    : false;

  const toggleChip = (chip: string) => {
    setErrorMsg(null);
    setSelectedChips((prev) =>
      prev.includes(chip) ? prev.filter((c) => c !== chip) : [...prev, chip]
    );
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {payment && (
        <motion.div
          key="quick-note-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-50 !m-0 flex items-end justify-center bg-[#0F2329]/55 p-0 backdrop-blur-sm sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="quick-note-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.div
            key="quick-note-panel"
            initial={{ opacity: 0, y: 12, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.99 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            className="max-h-[92svh] w-full max-w-lg overflow-y-auto rounded-t-[28px] border border-[#E1E6E6] bg-white p-6 shadow-mega sm:rounded-[28px]"
          >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="quick-note-title" className="text-xl font-semibold tracking-tight text-[#0F2329]">
              Add quick note
            </h2>
            <p className="mt-1 font-mono text-xs text-[#4B5D60]">
              {payment.upi_ref}, {formatInrFromPaise(payment.amount_paise)},{' '}
              {formatDateTimeIst(payment.paid_at)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close quick note dialog"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-[#E7EBEB] text-[#0F2329] transition hover:bg-[#0F2329] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {isOlderThan24h && (
          <div className="mt-4 rounded-2xl border border-[#E5C13B] bg-[#FEF9E3] px-4 py-3 text-xs text-[#7A5908]">
            This payment occurred more than 24 hours ago. The server records today's timestamp and marks the note{' '}
            <strong>Added later</strong>.
          </div>
        )}

        <form
          className="mt-5 space-y-5"
          onSubmit={(e) => {
            e.preventDefault();
            saveMutation.mutate();
          }}
        >
          <div>
            <span className="block text-xs font-semibold text-[#0F2329]">
              What was this payment for?
            </span>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {chips.map((chip) => {
                const active = selectedChips.includes(chip);
                return (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => toggleChip(chip)}
                    aria-pressed={active}
                    className={`rounded-full border px-4 py-1.5 text-xs font-semibold transition ${
                      active
                        ? 'border-[#0F2329] bg-[#0F2329] text-white'
                        : 'border-[#E1E6E6] bg-white text-[#4B5D60] hover:border-[#0F2329] hover:text-[#0F2329]'
                    }`}
                  >
                    {chip}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label htmlFor="quick-note-text" className="text-xs font-semibold text-[#0F2329]">
                Optional note
              </label>
              <span className="text-[11px] tabular-nums text-[#64748B]">{text.length}/140</span>
            </div>
            <textarea
              id="quick-note-text"
              rows={3}
              maxLength={140}
              value={text}
              onChange={(e) => {
                setErrorMsg(null);
                setText(e.target.value);
              }}
              placeholder="Example: NovaPhone 5G handed over at counter with warranty card."
              className="input-field mt-1.5"
            />
          </div>

          <div>
            <label htmlFor="quick-note-file" className="block text-xs font-semibold text-[#0F2329]">
              Optional bill or invoice
            </label>
            <label
              htmlFor="quick-note-file"
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                setErrorMsg(null);
                const picked = e.dataTransfer.files?.[0] ?? null;
                if (picked && picked.size > 5 * 1024 * 1024) {
                  setErrorMsg('File exceeds the 5 MB limit.');
                  return;
                }
                if (picked) setFile(picked);
              }}
              className={`mt-1.5 flex cursor-pointer items-center justify-between rounded-2xl border border-dashed px-4 py-3 text-xs text-[#4B5D60] transition duration-200 ${
                dragging
                  ? 'border-[#1769FF] bg-[#EEF4FF] shadow-cobalt'
                  : 'border-[#CBD5D5] bg-[#F3F5F5] hover:border-[#1769FF] hover:bg-white'
              }`}
            >
              <span className="flex min-w-0 items-center gap-2 truncate">
                <Paperclip className="h-4 w-4 shrink-0 text-[#1769FF]" />
                <span className="truncate">
                  {file ? file.name : dragging ? 'Drop bill file here' : 'Drop or attach PDF, PNG, or JPEG (max 5 MB)'}
                </span>
              </span>
              {file && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    setFile(null);
                  }}
                  className="ml-2 shrink-0 font-semibold text-[#B91C1C] hover:underline"
                >
                  Remove
                </button>
              )}
            </label>
            <input
              id="quick-note-file"
              type="file"
              accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
              className="sr-only"
              onChange={(e) => {
                const picked = e.target.files?.[0] ?? null;
                setErrorMsg(null);
                if (picked && picked.size > 5 * 1024 * 1024) {
                  setErrorMsg('File exceeds the 5 MB limit.');
                  return;
                }
                setFile(picked);
              }}
            />
          </div>

          {errorMsg && (
            <div
              className="flex items-start gap-2 rounded-lg border border-[#FECDD3] bg-[#FFF1F2] px-3.5 py-2.5 text-xs text-[#9F1239]"
              role="alert"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#BE123C]" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button type="button" onClick={onClose} className="slate-pill-secondary px-4 py-2 text-xs">
              Cancel
            </button>
            <button type="submit" disabled={saveMutation.isPending} className="slate-pill-primary px-5 py-2 text-xs">
              {saveMutation.isPending ? 'Saving...' : 'Save note'}
            </button>
          </div>
        </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
