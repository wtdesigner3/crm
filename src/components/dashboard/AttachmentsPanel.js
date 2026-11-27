'use client';

import { useState, useEffect, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import ConfirmDeleteModal from '@/components/dashboard/ConfirmDeleteModal';
import {
  Paperclip,
  Upload,
  Download,
  Trash2,
  FileText,
  Image as ImageIcon,
  FileSpreadsheet,
  AlertTriangle,
  Loader2,
  File,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';

const MAX_CLIENT_SIZE_BYTES = 4 * 1024 * 1024; // 4 MB

function formatBytes(bytes, decimals = 1) {
  if (!bytes || bytes === 0) return '0 B';
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(dm))} ${sizes[i]}`;
}

function getFileIcon(mimeType = '', filename = '') {
  const lowerName = filename.toLowerCase();
  if (mimeType.includes('pdf') || lowerName.endsWith('.pdf')) {
    return <FileText className="w-5 h-5 text-rose-500" />;
  }
  if (mimeType.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(lowerName)) {
    return <ImageIcon className="w-5 h-5 text-blue-500" />;
  }
  if (
    mimeType.includes('spreadsheet') ||
    mimeType.includes('csv') ||
    /\.(xlsx|csv)$/i.test(lowerName)
  ) {
    return <FileSpreadsheet className="w-5 h-5 text-emerald-500" />;
  }
  if (mimeType.includes('wordprocessingml') || lowerName.endsWith('.docx')) {
    return <FileText className="w-5 h-5 text-indigo-500" />;
  }
  return <File className="w-5 h-5 text-muted-foreground" />;
}

export default function AttachmentsPanel({
  relatedToType,
  relatedToId,
  canEdit = true,
  canView = true,
  title = 'Attachments',
  description = 'Manage files and documents associated with this record.',
  className = '',
}) {
  const fileInputRef = useRef(null);

  const [attachments, setAttachments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Delete modal state
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deletingAttachment, setDeletingAttachment] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);

  async function fetchAttachments() {
    if (!relatedToType || !relatedToId || !canView) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/attachments?relatedToType=${relatedToType}&relatedToId=${relatedToId}`);
      const data = await res.json();
      if (res.ok && data.success) {
        setAttachments(data.attachments || []);
      } else {
        setError(data.message || 'Failed to load attachments');
      }
    } catch (err) {
      setError(err.message || 'Network error loading attachments');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchAttachments();
  }, [relatedToType, relatedToId, canView]);

  async function handleFileSelect(e) {
    const file = e.target.files?.[0];
    if (!file) return;

    // Reset input value so same file can be re-selected if needed
    e.target.value = '';

    setError('');
    setSuccessMsg('');

    // Client-side early size check
    if (file.size > MAX_CLIENT_SIZE_BYTES) {
      setError(`File exceeds the 4 MB limit (selected file is ${(file.size / (1024 * 1024)).toFixed(2)} MB)`);
      return;
    }

    setUploading(true);

    try {
      const formData = new FormData();
      formData.append('relatedToType', relatedToType);
      formData.append('relatedToId', relatedToId);
      formData.append('file', file);

      const res = await fetch('/api/attachments', {
        method: 'POST',
        body: formData,
      });

      const data = await res.json();

      if (res.ok && data.success) {
        setSuccessMsg(`"${file.name}" uploaded successfully`);
        setTimeout(() => setSuccessMsg(''), 4000);
        fetchAttachments();
      } else {
        setError(data.message || 'Upload failed');
      }
    } catch (err) {
      setError(err.message || 'Network error during upload');
    } finally {
      setUploading(false);
    }
  }

  async function handleDeleteConfirm() {
    if (!deletingAttachment) return;
    setIsDeleting(true);
    setError('');

    try {
      const res = await fetch(`/api/attachments/${deletingAttachment._id}`, {
        method: 'DELETE',
      });
      const data = await res.json();

      if (res.ok && data.success) {
        setDeleteModalOpen(false);
        setDeletingAttachment(null);
        fetchAttachments();
      } else {
        setError(data.message || 'Failed to delete attachment');
      }
    } catch (err) {
      setError(err.message || 'Network error during deletion');
    } finally {
      setIsDeleting(false);
    }
  }

  return (
    <Card className={`border border-border/80 shadow-xs ${className}`}>
      <CardHeader className="pb-3 border-b border-border/40">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <CardTitle className="text-sm font-bold flex items-center gap-2">
              <Paperclip className="w-4 h-4 text-primary" />
              {title}
              <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-muted text-muted-foreground">
                {attachments.length}/20
              </span>
            </CardTitle>
            {description && <p className="text-xs text-muted-foreground mt-0.5">{description}</p>}
          </div>

          {canEdit && (
            <div>
              <input
                ref={fileInputRef}
                type="file"
                onChange={handleFileSelect}
                disabled={uploading || attachments.length >= 20}
                className="hidden"
                accept=".pdf,.png,.jpg,.jpeg,.webp,.docx,.xlsx,.csv,.txt"
              />
              <Button
                size="sm"
                variant="outline"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploading || attachments.length >= 20}
                className="h-8 gap-1.5 text-xs font-semibold"
              >
                {uploading ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Uploading...</span>
                  </>
                ) : (
                  <>
                    <Upload className="w-3.5 h-3.5" />
                    <span>Add File</span>
                  </>
                )}
              </Button>
            </div>
          )}
        </div>
      </CardHeader>

      <CardContent className="pt-4 space-y-4">
        {error && (
          <div className="p-3 text-xs rounded-xl bg-destructive/10 text-destructive font-medium border border-destructive/20 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="flex-1">{error}</div>
            <button
              type="button"
              onClick={() => setError('')}
              className="text-muted-foreground hover:text-foreground text-xs"
            >
              ✕
            </button>
          </div>
        )}

        {successMsg && (
          <div className="p-3 text-xs rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-medium border border-emerald-500/20 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        {loading ? (
          <div className="py-8 text-center text-xs text-muted-foreground flex items-center justify-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-primary" />
            <span>Loading attachments...</span>
          </div>
        ) : attachments.length === 0 ? (
          <div className="py-8 text-center rounded-xl border border-dashed border-border/70 p-6 space-y-2">
            <Paperclip className="w-8 h-8 text-muted-foreground/40 mx-auto" />
            <p className="text-xs font-medium text-muted-foreground">No files attached yet</p>
            {canEdit && (
              <p className="text-[11px] text-muted-foreground">
                Upload PDFs, Office documents (DOCX, XLSX), images, CSVs, or plain text up to 4 MB.
              </p>
            )}
          </div>
        ) : (
          <div className="divide-y divide-border/50">
            {attachments.map((att) => {
              const isCsv = att.mimeType === 'text/csv' || att.originalName.toLowerCase().endsWith('.csv');

              return (
                <div key={att._id} className="py-3 first:pt-0 last:pb-0 space-y-2">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-xl bg-muted flex items-center justify-center shrink-0">
                        {getFileIcon(att.mimeType, att.originalName)}
                      </div>

                      <div className="min-w-0">
                        <div className="font-semibold text-xs text-foreground truncate max-w-xs sm:max-w-md">
                          {att.originalName}
                        </div>
                        <div className="flex items-center gap-2 text-[11px] text-muted-foreground mt-0.5">
                          <span>{formatBytes(att.size)}</span>
                          <span>•</span>
                          <span>{new Date(att.createdAt).toLocaleDateString()}</span>
                          {att.uploadedBy?.name && (
                            <>
                              <span>•</span>
                              <span>by {att.uploadedBy.name}</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <a
                        href={`/api/attachments/${att._id}/download`}
                        download
                        className="inline-flex items-center justify-center h-8 w-8 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
                        title="Download attachment"
                      >
                        <Download className="w-4 h-4" />
                      </a>

                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => {
                            setDeletingAttachment(att);
                            setDeleteModalOpen(true);
                          }}
                          className="inline-flex items-center justify-center h-8 w-8 rounded-lg text-rose-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors"
                          title="Delete attachment"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* CSV Formula Injection Caution Warning */}
                  {isCsv && (
                    <div className="flex items-start gap-1.5 p-2 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-700 dark:text-amber-400 text-[11px] leading-tight">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>
                        <strong>Caution:</strong> Opening untrusted CSV files in spreadsheet applications (e.g. Excel)
                        may execute embedded formulas. Review raw text before opening.
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </CardContent>

      <ConfirmDeleteModal
        isOpen={deleteModalOpen}
        onClose={() => setDeleteModalOpen(false)}
        onConfirm={handleDeleteConfirm}
        title="Delete Attachment"
        message={`Are you sure you want to permanently delete "${deletingAttachment?.originalName}"? This action cannot be undone.`}
        isDeleting={isDeleting}
      />
    </Card>
  );
}
