'use client';

import { useState, useEffect } from 'react';
import { Badge } from '@/components/ui/badge';
import { ExternalLink, Mail, Phone } from 'lucide-react';

export default function CustomFieldsDisplay({ entityType, customFields }) {
  const [definitions, setDefinitions] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let ignore = false;
    async function loadDefs() {
      try {
        const res = await fetch(`/api/custom-fields?entityType=${entityType}`);
        if (res.ok) {
          const data = await res.json();
          if (!ignore) {
            setDefinitions(data.customFields || []);
          }
        }
      } catch (err) {
        console.error(`Failed to fetch custom fields for ${entityType}:`, err);
      } finally {
        if (!ignore) setLoading(false);
      }
    }

    loadDefs();
    return () => {
      ignore = true;
    };
  }, [entityType]);

  if (!customFields || loading) return null;

  // Normalize customFields to a plain object
  const fieldsObj = customFields instanceof Map ? Object.fromEntries(customFields) : customFields;

  // Filter definitions that have a populated value in fieldsObj
  const populated = definitions.filter((def) => {
    const val = fieldsObj[def.key];
    if (val === undefined || val === null || val === '') return false;
    if (Array.isArray(val) && val.length === 0) return false;
    return true;
  });

  if (populated.length === 0) return null;

  function renderValue(def, val) {
    if (def.type === 'boolean') {
      return (
        <Badge variant={val ? 'default' : 'secondary'} className="text-xs">
          {val ? 'Yes' : 'No'}
        </Badge>
      );
    }

    if (def.type === 'date') {
      return <span>{new Date(val).toLocaleDateString()}</span>;
    }

    if (def.type === 'url') {
      const href = String(val).startsWith('http') ? val : `https://${val}`;
      return (
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="text-blue-600 hover:underline inline-flex items-center gap-1 break-all"
        >
          <span>{val}</span>
          <ExternalLink className="w-3 h-3 shrink-0" />
        </a>
      );
    }

    if (def.type === 'email') {
      return (
        <a href={`mailto:${val}`} className="text-blue-600 hover:underline inline-flex items-center gap-1 break-all">
          <Mail className="w-3 h-3 shrink-0" />
          <span>{val}</span>
        </a>
      );
    }

    if (def.type === 'phone') {
      return (
        <a href={`tel:${val}`} className="text-foreground hover:underline inline-flex items-center gap-1">
          <Phone className="w-3 h-3 shrink-0 text-muted-foreground" />
          <span>{val}</span>
        </a>
      );
    }

    if (def.type === 'multiselect' && Array.isArray(val)) {
      return (
        <div className="flex flex-wrap gap-1">
          {val.map((item, idx) => (
            <Badge key={idx} variant="outline" className="text-xs font-medium">
              {item}
            </Badge>
          ))}
        </div>
      );
    }

    if (def.type === 'select') {
      return (
        <Badge variant="secondary" className="text-xs font-medium">
          {val}
        </Badge>
      );
    }

    return <span className="text-foreground break-words">{String(val)}</span>;
  }

  return (
    <div className="space-y-3 pt-3 border-t border-border/50">
      <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Custom Fields</p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
        {populated.map((def) => {
          const val = fieldsObj[def.key];
          return (
            <div key={def.key} className="space-y-0.5">
              <span className="text-muted-foreground block font-medium">{def.label}</span>
              <div className="font-semibold text-foreground text-sm">{renderValue(def, val)}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
