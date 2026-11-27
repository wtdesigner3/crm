'use client';

import { useState, useEffect } from 'react';
import FormField from './FormField';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Check } from 'lucide-react';

export default function CustomFieldsFormSection({ entityType, values = {}, onChange, disabled = false }) {
  const [definitions, setDefinitions] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let ignore = false;
    async function loadDefs() {
      try {
        const res = await fetch(`/api/custom-fields?entityType=${entityType}&activeOnly=true`);
        if (res.ok) {
          const data = await res.json();
          if (!ignore) {
            setDefinitions(data.customFields || []);
          }
        }
      } catch (err) {
        console.error(`Failed to load custom fields for ${entityType}:`, err);
      } finally {
        if (!ignore) setLoading(false);
      }
    }

    loadDefs();
    return () => {
      ignore = true;
    };
  }, [entityType]);

  if (loading || definitions.length === 0) {
    return null;
  }

  function handleFieldChange(key, val) {
    if (!onChange) return;
    const currentValues = values instanceof Map ? Object.fromEntries(values) : { ...values };
    onChange({
      ...currentValues,
      [key]: val,
    });
  }

  function toggleMultiSelectOption(key, option) {
    if (!onChange) return;
    const currentValues = values instanceof Map ? Object.fromEntries(values) : { ...values };
    const currentList = Array.isArray(currentValues[key]) ? currentValues[key] : [];
    const exists = currentList.includes(option);
    const updatedList = exists ? currentList.filter((item) => item !== option) : [...currentList, option];
    onChange({
      ...currentValues,
      [key]: updatedList,
    });
  }

  // Helper to extract clean value
  function getVal(key) {
    if (!values) return '';
    if (values instanceof Map) {
      return values.get(key) ?? '';
    }
    return values[key] ?? '';
  }

  return (
    <div className="space-y-3 pt-3 border-t border-border/60">
      <div className="flex items-center gap-2">
        <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Custom Fields</span>
        <div className="h-px bg-border/60 flex-1" />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {definitions.map((def) => {
          const val = getVal(def.key);

          // Type: boolean
          if (def.type === 'boolean') {
            return (
              <div key={def.key} className="sm:col-span-2 pt-1">
                <label className="flex items-center gap-2.5 text-sm text-foreground cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={Boolean(val)}
                    disabled={disabled}
                    onChange={(e) => handleFieldChange(def.key, e.target.checked)}
                    className="h-4 w-4 rounded border-input text-primary focus:ring-primary"
                  />
                  <span className="font-medium">{def.label}</span>
                  {def.required && <span className="text-destructive">*</span>}
                </label>
              </div>
            );
          }

          // Type: select
          if (def.type === 'select') {
            return (
              <FormField key={def.key} label={def.label} required={def.required}>
                <select
                  value={val || ''}
                  disabled={disabled}
                  required={def.required}
                  onChange={(e) => handleFieldChange(def.key, e.target.value)}
                  className="w-full h-10 px-3 rounded-md border border-input bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20 disabled:opacity-50"
                >
                  <option value="">Select {def.label}...</option>
                  {(def.options || []).map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </FormField>
            );
          }

          // Type: multiselect
          if (def.type === 'multiselect') {
            const selectedList = Array.isArray(val) ? val : [];
            return (
              <div key={def.key} className="sm:col-span-2 space-y-1.5">
                <label className="text-xs font-medium text-foreground">
                  {def.label} {def.required && <span className="text-destructive">*</span>}
                </label>
                <div className="flex flex-wrap gap-1.5 p-2 rounded-lg border border-input bg-muted/20 min-h-[42px]">
                  {(def.options || []).map((opt) => {
                    const isSelected = selectedList.includes(opt);
                    return (
                      <button
                        key={opt}
                        type="button"
                        disabled={disabled}
                        onClick={() => toggleMultiSelectOption(def.key, opt)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium transition-all ${
                          isSelected
                            ? 'bg-primary text-primary-foreground shadow-xs'
                            : 'bg-background hover:bg-muted text-muted-foreground hover:text-foreground border border-border'
                        }`}
                      >
                        {isSelected && <Check className="w-3 h-3 stroke-[2.5]" />}
                        <span>{opt}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          }

          // Type: number
          if (def.type === 'number') {
            return (
              <FormField key={def.key} label={def.label} required={def.required}>
                <Input
                  type="number"
                  placeholder={def.label}
                  value={val !== null && val !== undefined ? val : ''}
                  disabled={disabled}
                  required={def.required}
                  onChange={(e) =>
                    handleFieldChange(def.key, e.target.value === '' ? '' : parseFloat(e.target.value))
                  }
                />
              </FormField>
            );
          }

          // Type: date
          if (def.type === 'date') {
            const formattedDate = val ? new Date(val).toISOString().split('T')[0] : '';
            return (
              <FormField key={def.key} label={def.label} required={def.required}>
                <Input
                  type="date"
                  value={formattedDate}
                  disabled={disabled}
                  required={def.required}
                  onChange={(e) => handleFieldChange(def.key, e.target.value)}
                />
              </FormField>
            );
          }

          // Type: url
          if (def.type === 'url') {
            return (
              <FormField key={def.key} label={def.label} required={def.required}>
                <Input
                  type="url"
                  placeholder="https://..."
                  value={val || ''}
                  disabled={disabled}
                  required={def.required}
                  onChange={(e) => handleFieldChange(def.key, e.target.value)}
                />
              </FormField>
            );
          }

          // Type: email
          if (def.type === 'email') {
            return (
              <FormField key={def.key} label={def.label} required={def.required}>
                <Input
                  type="email"
                  placeholder="name@company.com"
                  value={val || ''}
                  disabled={disabled}
                  required={def.required}
                  onChange={(e) => handleFieldChange(def.key, e.target.value)}
                />
              </FormField>
            );
          }

          // Type: phone
          if (def.type === 'phone') {
            return (
              <FormField key={def.key} label={def.label} required={def.required}>
                <Input
                  type="tel"
                  placeholder="+1 (555) 000-0000"
                  value={val || ''}
                  disabled={disabled}
                  required={def.required}
                  onChange={(e) => handleFieldChange(def.key, e.target.value)}
                />
              </FormField>
            );
          }

          // Default fallback: text
          return (
            <FormField key={def.key} label={def.label} required={def.required}>
              <Input
                type="text"
                placeholder={def.label}
                value={val || ''}
                disabled={disabled}
                required={def.required}
                onChange={(e) => handleFieldChange(def.key, e.target.value)}
              />
            </FormField>
          );
        })}
      </div>
    </div>
  );
}
