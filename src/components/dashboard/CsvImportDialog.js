'use client';

import { useState, useRef } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { parseCsv } from '@/lib/csv';
import {
  Upload,
  FileSpreadsheet,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  ArrowLeft,
  RefreshCw,
  XCircle,
  HelpCircle,
} from 'lucide-react';

const CONTACT_FIELDS = [
  { key: 'name', label: 'Full Name', required: true, aliases: ['name', 'fullname', 'full name', 'contact name', 'first name'] },
  { key: 'email', label: 'Email Address', required: false, aliases: ['email', 'email address', 'mail'] },
  { key: 'phone', label: 'Phone Number', required: false, aliases: ['phone', 'mobile', 'tel', 'phone number', 'cell'] },
  { key: 'company', label: 'Company', required: false, aliases: ['company', 'organization', 'company name', 'account'] },
  { key: 'title', label: 'Job Title', required: false, aliases: ['title', 'job title', 'jobtitle', 'position', 'role'] },
  { key: 'stage', label: 'Lifecycle Stage', required: false, aliases: ['stage', 'status', 'lifecycle'] },
];

const LEAD_FIELDS = [
  { key: 'name', label: 'Full Name', required: true, aliases: ['name', 'fullname', 'full name', 'lead name'] },
  { key: 'email', label: 'Email Address', required: false, aliases: ['email', 'email address', 'mail'] },
  { key: 'phone', label: 'Phone Number', required: false, aliases: ['phone', 'mobile', 'tel', 'phone number'] },
  { key: 'company', label: 'Company Name', required: false, aliases: ['company', 'company name', 'organization'] },
  { key: 'status', label: 'Status', required: false, aliases: ['status', 'lead status'] },
  { key: 'source', label: 'Lead Source', required: false, aliases: ['source', 'lead source'] },
  { key: 'notes', label: 'Notes', required: false, aliases: ['notes', 'note', 'description'] },
];

export default function CsvImportDialog({
  open,
  onOpenChange,
  entityType = 'contact', // 'contact' | 'lead'
  onSuccess,
}) {
  const isContact = entityType === 'contact';
  const targetFields = isContact ? CONTACT_FIELDS : LEAD_FIELDS;
  const entityLabel = isContact ? 'Contacts' : 'Leads';

  // Steps: 1 = Upload, 2 = Mapping, 3 = Preview, 4 = Results
  const [step, setStep] = useState(1);
  const [fileName, setFileName] = useState('');
  const [rawHeaders, setRawHeaders] = useState([]);
  const [parsedRows, setParsedRows] = useState([]);
  const [columnMapping, setColumnMapping] = useState({});
  const [fileError, setFileError] = useState('');

  // Execution state
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState(null);

  const fileInputRef = useRef(null);

  const resetState = () => {
    setStep(1);
    setFileName('');
    setRawHeaders([]);
    setParsedRows([]);
    setColumnMapping({});
    setFileError('');
    setImporting(false);
    setImportResult(null);
  };

  const handleClose = () => {
    resetState();
    onOpenChange(false);
  };

  // Step 1: Handle File Selection & Parse
  const handleFileChange = (e) => {
    setFileError('');
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.name.toLowerCase().endsWith('.csv')) {
      setFileError('Please select a valid CSV file (.csv)');
      return;
    }

    setFileName(file.name);
    const reader = new FileReader();

    reader.onload = (event) => {
      try {
        const text = event.target?.result;
        const { headers, rows } = parseCsv(text);

        if (!headers || headers.length === 0 || rows.length === 0) {
          setFileError('The CSV file appears to be empty or contains no data rows.');
          return;
        }

        setRawHeaders(headers);
        setParsedRows(rows);

        // Auto-match headers to entity fields
        const initialMapping = {};
        headers.forEach((h) => {
          const norm = h.toLowerCase().trim();
          const match = targetFields.find((f) => f.aliases.includes(norm));
          if (match) {
            initialMapping[h] = match.key;
          } else {
            initialMapping[h] = '';
          }
        });

        setColumnMapping(initialMapping);
        setStep(2);
      } catch (err) {
        setFileError(`Failed to parse CSV file: ${err.message}`);
      }
    };

    reader.onerror = () => {
      setFileError('Error reading file. Please try again.');
    };

    reader.readAsText(file);
  };

  // Check if mapping satisfies required fields
  const isMappingValid = () => {
    const mappedTargetKeys = Object.values(columnMapping);
    return targetFields
      .filter((f) => f.required)
      .every((f) => mappedTargetKeys.includes(f.key));
  };

  // Step 3: Transform parsed rows using user's mapping
  const getMappedRows = () => {
    return parsedRows.map((row) => {
      const mapped = {};
      Object.entries(columnMapping).forEach(([csvHeader, targetKey]) => {
        if (targetKey && row[csvHeader] !== undefined) {
          mapped[targetKey] = row[csvHeader];
        }
      });
      return mapped;
    });
  };

  // Step 4: Execute Import
  const handleExecuteImport = async () => {
    setImporting(true);
    setFileError('');
    const mappedRows = getMappedRows();

    try {
      const endpoint = isContact ? '/api/contacts/import' : '/api/leads/import';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rows: mappedRows }),
      });

      const json = await res.json();
      if (!res.ok && !json.summary) {
        throw new Error(json.message || `Import request failed with status ${res.status}`);
      }

      setImportResult(json);
      setStep(4);
    } catch (err) {
      setFileError(err.message || 'Import failed');
    } finally {
      setImporting(false);
    }
  };

  const handleFinish = () => {
    if (onSuccess && importResult?.summary?.imported > 0) {
      onSuccess();
    }
    handleClose();
  };

  return (
    <Dialog open={open} onOpenChange={(v) => (v ? null : handleClose())}>
      <DialogContent className="max-w-2xl max-h-[90vh] flex flex-col p-6 overflow-hidden">
        <DialogHeader className="border-b pb-4">
          <div className="flex items-center justify-between">
            <DialogTitle className="text-xl font-bold flex items-center gap-2">
              <FileSpreadsheet className="w-5 h-5 text-primary" />
              Import {entityLabel} from CSV
            </DialogTitle>
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground font-medium">
              <span className={`px-2 py-0.5 rounded-full ${step === 1 ? 'bg-primary text-primary-foreground font-bold' : 'bg-muted'}`}>1</span>
              <span>Upload</span>
              <span>→</span>
              <span className={`px-2 py-0.5 rounded-full ${step === 2 ? 'bg-primary text-primary-foreground font-bold' : 'bg-muted'}`}>2</span>
              <span>Map</span>
              <span>→</span>
              <span className={`px-2 py-0.5 rounded-full ${step === 3 ? 'bg-primary text-primary-foreground font-bold' : 'bg-muted'}`}>3</span>
              <span>Preview</span>
              <span>→</span>
              <span className={`px-2 py-0.5 rounded-full ${step === 4 ? 'bg-primary text-primary-foreground font-bold' : 'bg-muted'}`}>4</span>
              <span>Results</span>
            </div>
          </div>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto py-4 space-y-4">
          {fileError && (
            <div className="flex items-center gap-2.5 p-3 rounded-lg bg-destructive/10 text-destructive text-sm font-medium border border-destructive/20">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{fileError}</span>
            </div>
          )}

          {/* STEP 1: Upload File */}
          {step === 1 && (
            <div className="flex flex-col items-center justify-center p-8 border-2 border-dashed border-border hover:border-primary/50 rounded-2xl bg-muted/20 transition-colors text-center space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-primary/10 flex items-center justify-center text-primary">
                <Upload className="w-7 h-7" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-semibold text-foreground">Upload CSV File</h3>
                <p className="text-xs text-muted-foreground max-w-sm">
                  Select a CSV spreadsheet with contact details. Standard RFC 4180 format with header row is supported.
                </p>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept=".csv"
                className="hidden"
                onChange={handleFileChange}
              />

              <Button
                onClick={() => fileInputRef.current?.click()}
                className="rounded-full px-6 gap-2"
              >
                <FileSpreadsheet className="w-4 h-4" /> Browse CSV File
              </Button>
            </div>
          )}

          {/* STEP 2: Column Mapping */}
          {step === 2 && (
            <div className="space-y-4">
              <div className="flex items-center justify-between text-xs text-muted-foreground bg-muted/40 p-3 rounded-lg border">
                <span>File: <strong className="text-foreground">{fileName}</strong></span>
                <span>Detected Columns: <strong className="text-foreground">{rawHeaders.length}</strong></span>
                <span>Total Rows: <strong className="text-foreground">{parsedRows.length}</strong></span>
              </div>

              <p className="text-xs text-muted-foreground">
                Match each column from your CSV file to a CRM field. Required fields are marked with an asterisk (*).
              </p>

              <div className="space-y-2 border rounded-xl divide-y max-h-[360px] overflow-y-auto p-2 bg-card">
                {rawHeaders.map((header) => {
                  const currentTarget = columnMapping[header] || '';
                  return (
                    <div key={header} className="flex items-center justify-between p-2 gap-4 text-sm">
                      <div className="w-1/2">
                        <div className="font-semibold text-foreground truncate">{header}</div>
                        <div className="text-[11px] text-muted-foreground truncate">
                          Sample: {parsedRows[0]?.[header] || '(blank)'}
                        </div>
                      </div>

                      <div className="w-1/2">
                        <select
                          className="w-full text-xs border border-input rounded-md px-2.5 py-1.5 bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
                          value={currentTarget}
                          onChange={(e) =>
                            setColumnMapping((prev) => ({
                              ...prev,
                              [header]: e.target.value,
                            }))
                          }
                        >
                          <option value="">— Skip Column —</option>
                          {targetFields.map((f) => (
                            <option key={f.key} value={f.key}>
                              {f.label} {f.required ? '*' : ''}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  );
                })}
              </div>

              {!isMappingValid() && (
                <div className="text-xs text-amber-600 dark:text-amber-400 font-medium flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  Please map the required field: Full Name *
                </div>
              )}
            </div>
          )}

          {/* STEP 3: Preview */}
          {step === 3 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Previewing first {Math.min(parsedRows.length, 5)} rows of mapped data</span>
                <span className="font-semibold text-foreground">Total: {parsedRows.length} rows ready</span>
              </div>

              <div className="border rounded-xl overflow-x-auto max-h-[320px]">
                <table className="w-full text-left text-xs">
                  <thead className="bg-muted/60 border-b font-semibold text-muted-foreground uppercase tracking-wider">
                    <tr>
                      <th className="p-2.5">#</th>
                      {targetFields
                        .filter((f) => Object.values(columnMapping).includes(f.key))
                        .map((f) => (
                          <th key={f.key} className="p-2.5 whitespace-nowrap">{f.label}</th>
                        ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {getMappedRows().slice(0, 5).map((row, idx) => (
                      <tr key={idx} className="hover:bg-muted/20">
                        <td className="p-2.5 text-muted-foreground">{idx + 1}</td>
                        {targetFields
                          .filter((f) => Object.values(columnMapping).includes(f.key))
                          .map((f) => (
                            <td key={f.key} className="p-2.5 whitespace-nowrap font-medium text-foreground">
                              {row[f.key] || <span className="text-muted-foreground italic">—</span>}
                            </td>
                          ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* STEP 4: Results */}
          {step === 4 && importResult && (
            <div className="space-y-4">
              <div className="grid grid-cols-3 gap-3 text-center">
                <div className="p-3 rounded-xl border bg-muted/30">
                  <div className="text-xs text-muted-foreground uppercase font-semibold">Total Rows</div>
                  <div className="text-2xl font-bold text-foreground mt-0.5">{importResult.summary?.total || 0}</div>
                </div>
                <div className="p-3 rounded-xl border bg-emerald-500/10 border-emerald-500/20">
                  <div className="text-xs text-emerald-600 dark:text-emerald-400 uppercase font-semibold">Imported</div>
                  <div className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">{importResult.summary?.imported || 0}</div>
                </div>
                <div className="p-3 rounded-xl border bg-rose-500/10 border-rose-500/20">
                  <div className="text-xs text-rose-600 dark:text-rose-400 uppercase font-semibold">Failed / Skipped</div>
                  <div className="text-2xl font-bold text-rose-600 dark:text-rose-400 mt-0.5">{importResult.summary?.failed || 0}</div>
                </div>
              </div>

              {importResult.errors && importResult.errors.length > 0 ? (
                <div className="space-y-2">
                  <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    Error Log ({importResult.errors.length})
                  </h4>
                  <div className="border rounded-xl divide-y max-h-[240px] overflow-y-auto text-xs bg-muted/10">
                    {importResult.errors.map((err, i) => (
                      <div key={i} className="p-2.5 flex items-start justify-between gap-3">
                        <div className="space-y-0.5">
                          <span className="font-semibold text-foreground">Row {err.row}: </span>
                          <span className="text-muted-foreground font-mono">{err.identifier}</span>
                        </div>
                        <span className="text-rose-600 dark:text-rose-400 font-medium text-right shrink-0">
                          {err.reason}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-700 dark:text-emerald-400 flex items-center gap-3">
                  <CheckCircle2 className="w-5 h-5 shrink-0" />
                  <span className="text-sm font-medium">All records imported cleanly with zero errors!</span>
                </div>
              )}
            </div>
          )}
        </div>

        <DialogFooter className="border-t pt-4 flex items-center justify-between sm:justify-between w-full">
          {step === 1 && (
            <Button variant="ghost" onClick={handleClose}>
              Cancel
            </Button>
          )}

          {step === 2 && (
            <>
              <Button variant="outline" onClick={() => setStep(1)} className="gap-1.5">
                <ArrowLeft className="w-4 h-4" /> Back to Upload
              </Button>
              <Button
                onClick={() => setStep(3)}
                disabled={!isMappingValid()}
                className="gap-1.5"
              >
                Next: Preview <ArrowRight className="w-4 h-4" />
              </Button>
            </>
          )}

          {step === 3 && (
            <>
              <Button variant="outline" onClick={() => setStep(2)} className="gap-1.5">
                <ArrowLeft className="w-4 h-4" /> Back to Mapping
              </Button>
              <Button
                onClick={handleExecuteImport}
                disabled={importing}
                className="gap-1.5"
              >
                {importing ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" /> Importing...
                  </>
                ) : (
                  <>
                    Start Import ({parsedRows.length})
                  </>
                )}
              </Button>
            </>
          )}

          {step === 4 && (
            <Button onClick={handleFinish} className="w-full sm:w-auto ml-auto">
              Done
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
