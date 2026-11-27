'use client';

import { useState, useEffect, useRef } from 'react';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Plus, X, Search, Check, Tag as TagIcon, Loader2 } from 'lucide-react';

const PALETTE = [
  '#3b82f6', // Blue
  '#10b981', // Emerald
  '#8b5cf6', // Violet
  '#f59e0b', // Amber
  '#ef4444', // Red
  '#ec4899', // Pink
  '#06b6d4', // Cyan
  '#6366f1', // Indigo
  '#14b8a6', // Teal
  '#f97316', // Orange
];

export default function TagPicker({
  value = [], // Array of tag ObjectIds or populated tag objects
  onChange,
  disabled = false,
  placeholder = 'Select or create tags...',
}) {
  const [tags, setTags] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');
  const containerRef = useRef(null);

  useEffect(() => {
    let ignore = false;
    async function loadTags() {
      try {
        const res = await fetch('/api/tags');
        if (res.ok) {
          const data = await res.json();
          if (!ignore) {
            setTags(data.tags || []);
          }
        }
      } catch (err) {
        console.error('Failed to load tags in TagPicker:', err);
      } finally {
        if (!ignore) setLoading(false);
      }
    }

    loadTags();
    return () => {
      ignore = true;
    };
  }, []);

  // Close dropdown on click outside
  useEffect(() => {
    function handleClickOutside(e) {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  // Normalize selected values into array of IDs
  const selectedIds = Array.isArray(value)
    ? value.map((v) => (typeof v === 'object' && v !== null ? (v._id || v.id).toString() : String(v)))
    : [];

  // Map selected IDs to known tag objects
  const selectedTags = selectedIds
    .map((id) => {
      const found = tags.find((t) => (t._id || t.id).toString() === id);
      if (found) return found;
      // If object was passed in value
      if (Array.isArray(value)) {
        const directObj = value.find((v) => typeof v === 'object' && (v._id || v.id)?.toString() === id);
        if (directObj) return directObj;
      }
      return { _id: id, name: 'Tag', color: '#64748b' };
    })
    .filter(Boolean);

  const cleanSearch = search.trim();
  const searchLower = cleanSearch.toLowerCase();

  // Filter available tags (matching search and not yet selected)
  const filteredTags = tags.filter((t) => {
    const isAlreadySelected = selectedIds.includes((t._id || t.id).toString());
    if (isAlreadySelected) return false;
    if (!searchLower) return true;
    return t.name.toLowerCase().includes(searchLower);
  });

  // Check if search matches an existing tag name exactly (case-insensitive)
  const exactMatchExists = tags.some((t) => t.name.trim().toLowerCase() === searchLower);

  function handleSelectTag(tag) {
    if (disabled) return;
    const tagId = (tag._id || tag.id).toString();
    if (!selectedIds.includes(tagId)) {
      onChange([...selectedIds, tagId]);
    }
    setSearch('');
    setIsOpen(false);
  }

  function handleRemoveTag(tagId) {
    if (disabled) return;
    onChange(selectedIds.filter((id) => id !== tagId.toString()));
  }

  async function handleCreateTag() {
    if (!cleanSearch || creating || disabled) return;
    setCreating(true);
    setCreateError('');

    // Deterministically pick color from palette based on tag name
    const colorIndex = Math.abs(cleanSearch.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0)) % PALETTE.length;
    const color = PALETTE[colorIndex];

    try {
      const res = await fetch('/api/tags', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: cleanSearch, color }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        setCreateError(data.message || 'Failed to create tag');
        setCreating(false);
        return;
      }

      const newTag = data.tag;
      setTags((prev) => [...prev, newTag]);
      onChange([...selectedIds, (newTag._id || newTag.id).toString()]);
      setSearch('');
      setIsOpen(false);
    } catch (err) {
      setCreateError(err.message || 'Error creating tag');
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="relative space-y-2" ref={containerRef}>
      {/* Selected tags badge strip */}
      <div className="flex flex-wrap items-center gap-1.5 min-h-[38px] p-1.5 rounded-lg border border-input bg-background focus-within:ring-2 focus-within:ring-primary/20">
        {selectedTags.map((tag) => (
          <span
            key={tag._id || tag.id}
            className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold text-white shadow-xs"
            style={{ backgroundColor: tag.color || '#3b82f6' }}
          >
            <span>{tag.name}</span>
            {!disabled && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleRemoveTag(tag._id || tag.id);
                }}
                className="hover:opacity-75 transition-opacity ml-0.5 rounded-full"
                title="Remove tag"
              >
                <X className="w-3 h-3 stroke-[2.5]" />
              </button>
            )}
          </span>
        ))}

        {/* Input for searching / inline creating */}
        <input
          type="text"
          value={search}
          disabled={disabled}
          placeholder={selectedTags.length === 0 ? placeholder : 'Add another tag...'}
          onFocus={() => setIsOpen(true)}
          onChange={(e) => {
            setSearch(e.target.value);
            setIsOpen(true);
            setCreateError('');
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              if (cleanSearch && !exactMatchExists) {
                handleCreateTag();
              } else if (filteredTags.length > 0) {
                handleSelectTag(filteredTags[0]);
              }
            }
          }}
          className="flex-1 min-w-[120px] bg-transparent border-0 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none px-1 h-6"
        />
      </div>

      {createError && (
        <p className="text-[11px] text-destructive font-medium px-1">{createError}</p>
      )}

      {/* Dropdown menu */}
      {isOpen && (
        <div className="absolute z-50 top-full mt-1 w-full max-w-md rounded-xl border border-border bg-popover p-1 shadow-lg text-popover-foreground animate-in fade-in-0 zoom-in-95">
          <div className="max-h-48 overflow-y-auto space-y-0.5 p-1 no-scrollbar">
            {loading ? (
              <div className="p-3 text-center text-xs text-muted-foreground flex items-center justify-center gap-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading tags...
              </div>
            ) : filteredTags.length === 0 && !cleanSearch ? (
              <div className="p-3 text-center text-xs text-muted-foreground">
                No tags available. Type a name to create one.
              </div>
            ) : (
              filteredTags.map((t) => (
                <button
                  key={t._id}
                  type="button"
                  onClick={() => handleSelectTag(t)}
                  className="w-full flex items-center justify-between px-2.5 py-1.5 text-xs rounded-lg hover:bg-muted transition-colors text-left"
                >
                  <div className="flex items-center gap-2">
                    <span
                      className="w-3 h-3 rounded-full shrink-0"
                      style={{ backgroundColor: t.color || '#3b82f6' }}
                    />
                    <span className="font-medium text-foreground">{t.name}</span>
                  </div>
                  <Plus className="w-3.5 h-3.5 text-muted-foreground" />
                </button>
              ))
            )}

            {/* Inline creation option when typed text doesn't match an existing tag */}
            {cleanSearch && !exactMatchExists && (
              <button
                type="button"
                disabled={creating}
                onClick={handleCreateTag}
                className="w-full flex items-center gap-2 px-2.5 py-2 text-xs font-semibold rounded-lg bg-primary/10 text-primary hover:bg-primary/20 transition-colors text-left mt-1 border border-primary/20"
              >
                {creating ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                ) : (
                  <Plus className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>
                  Create new tag <strong>&ldquo;{cleanSearch}&rdquo;</strong>
                </span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
