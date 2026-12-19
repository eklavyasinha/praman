import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import { AlertCircle, FileText, UploadCloud, X } from 'lucide-react';
import { api } from '../lib/api';

interface NoticeIntakeModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: (caseId: string) => void;
}

export function NoticeIntakeModal({ open, onClose, onCreated }: NoticeIntakeModalProps) {
  const queryClient = useQueryClient();
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const { data: samplesData } = useQuery({
    queryKey: ['sample-docs'],
    queryFn: api.getSampleDocs,
    enabled: open,
    staleTime: 10 * 60 * 1000,
  });

  useEffect(() => {
    if (!open) return;
    setSelectedFile(null);
    setErrorMsg(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const sampleNotices = (samplesData?.samples ?? []).filter((s) => s.kind === 'notice');

  const sampleMutation = useMutation({
    mutationFn: (sampleId: string) => api.intakeSampleNotice(sampleId),
    onSuccess: (detail) => {
      queryClient.invalidateQueries({ queryKey: ['cases'] });
      queryClient.invalidateQueries({ queryKey: ['overview'] });
      queryClient.invalidateQueries({ queryKey: ['needs-attention'] });
      onCreated(detail.case.id);
    },
    onError: (err: Error) => setErrorMsg(err.message),
  });

  const uploadMutation = useMutation({
    mutationFn: (file: File) => api.intakeUploadNotice(file),
    onSuccess: (detail) => {
      queryClient.invalidateQueries({ queryKey: ['cases'] });
      queryClient.invalidateQueries({ queryKey: ['overview'] });
      queryClient.invalidateQueries({ queryKey: ['needs-attention'] });
      onCreated(detail.case.id);
    },
    onError: (err: Error) => setErrorMsg(err.message),
  });

  const busy = sampleMutation.isPending || uploadMutation.isPending;

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          key="notice-intake-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-50 !m-0 flex items-end justify-center bg-[#0F2329]/55 p-0 backdrop-blur-sm sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="notice-intake-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !busy) onClose();
          }}
        >
          <motion.div
            key="notice-intake-panel"
            initial={{ opacity: 0, y: 12, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.99 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            className="max-h-[92svh] w-full max-w-xl overflow-y-auto rounded-t-[28px] border border-[#E1E6E6] bg-white p-6 shadow-mega sm:rounded-[28px]"
          >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="notice-intake-title" className="text-xl font-semibold tracking-tight text-[#0F2329]">
              I received a notice
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[#4B5D60]">
              Praman organises notice details, payment matches, and missing documents. Uploading a notice does not establish whether a hold is lawful or unlawful.
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label="Close notice intake dialog"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#E7EBEB] text-[#0F2329] transition hover:bg-[#0F2329] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-6 space-y-6">
          <div>
            <h3 className="text-xs font-semibold text-[#0F2329]">
              Bundled fictional sample notices
            </h3>
            <p className="mt-0.5 text-[11px] text-[#64748B]">
              Matched by SHA-256 using pre-recorded sample analysis (not processed by AI).
            </p>
            <div className="mt-3 divide-y divide-[#E1E6E6] overflow-hidden rounded-2xl border border-[#E1E6E6] bg-[#F8FAFA]">
              {sampleNotices.map((s) => (
                <div
                  key={s.sample_id}
                  className="flex flex-col justify-between gap-3 p-4 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0">
                    <div className="flex items-start gap-2 text-sm font-semibold text-[#0F2329]">
                      <FileText className="mt-0.5 h-4 w-4 shrink-0 text-[#1769FF]" />
                      <span className="leading-snug">{s.title}</span>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-[#4B5D60]">{s.description}</p>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setErrorMsg(null);
                      sampleMutation.mutate(s.sample_id);
                    }}
                    className="slate-pill-secondary shrink-0 px-4 py-2 text-xs text-[#1769FF]"
                  >
                    {sampleMutation.isPending && sampleMutation.variables === s.sample_id
                      ? 'Opening...'
                      : 'Open sample'}
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="border-t border-[#E1E6E6] pt-5">
            <h3 className="text-xs font-semibold text-[#0F2329]">Upload a notice file</h3>
            <p className="mt-0.5 text-[11px] text-[#64748B]">
              PDF, PNG, or JPEG up to 5 MB. Nothing is sent externally without explicit consent.
            </p>

            <label
              htmlFor="notice-upload-input"
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                setErrorMsg(null);
                const f = e.dataTransfer.files?.[0] ?? null;
                if (f && f.size > 5 * 1024 * 1024) {
                  setErrorMsg('File exceeds the 5 MB limit.');
                  return;
                }
                if (f) setSelectedFile(f);
              }}
              className={`mt-3 flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed px-4 py-7 text-center transition duration-200 ${
                dragging
                  ? 'scale-[1.01] border-[#1769FF] bg-[#EEF4FF] shadow-cobalt'
                  : 'border-[#CBD5D5] bg-[#F3F5F5] hover:border-[#1769FF] hover:bg-white'
              }`}
            >
              <UploadCloud className={`h-6 w-6 text-[#1769FF] transition-transform duration-200 ${dragging ? '-translate-y-1 scale-110' : ''}`} />
              <span className="mt-2 text-xs font-semibold text-[#0F2329]">
                {selectedFile ? selectedFile.name : dragging ? 'Drop notice file here' : 'Drop or choose PDF, PNG, or JPEG notice'}
              </span>
              <span className="mt-0.5 text-[11px] text-[#5A6D72]">
                {selectedFile
                  ? `${(selectedFile.size / 1024).toFixed(1)} KB selected`
                  : 'Verified by file signature before storage'}
              </span>
            </label>
            <input
              id="notice-upload-input"
              type="file"
              accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
              className="sr-only"
              onChange={(e) => {
                setErrorMsg(null);
                const f = e.target.files?.[0] ?? null;
                if (f && f.size > 5 * 1024 * 1024) {
                  setErrorMsg('File exceeds the 5 MB limit.');
                  return;
                }
                setSelectedFile(f);
              }}
            />

            <div className="mt-4 flex items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={busy}
                onClick={onClose}
                className="slate-pill-secondary px-4 py-2 text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!selectedFile || busy}
                onClick={() => {
                  if (selectedFile) {
                    setErrorMsg(null);
                    uploadMutation.mutate(selectedFile);
                  }
                }}
                className="slate-pill-primary px-5 py-2 text-xs"
              >
                {uploadMutation.isPending ? 'Validating...' : 'Upload and review'}
              </button>
            </div>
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
        </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
