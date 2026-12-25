import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Eye, EyeOff, ImagePlus, Loader2, RefreshCw, Trash2, Upload } from 'lucide-react';
import { AppSelect } from '../components/AppSelect';
import { ConfirmDialog } from '../components/ConfirmDialog';
import {
  apiCreateBackground,
  apiDeleteBackground,
  apiGetAdminBackgrounds,
  apiReplaceBackground,
  apiUpdateBackground,
} from '../services/cardRepository';
import { BackgroundLibraryItem } from '../types/card';

interface BackgroundLibraryAdminPageProps {
  getToken: () => Promise<string | null>;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read the image file.'));
    reader.readAsDataURL(file);
  });
}

export const BackgroundLibraryAdminPage: React.FC<BackgroundLibraryAdminPageProps> = ({ getToken }) => {
  const [items, setItems] = useState<BackgroundLibraryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [altText, setAltText] = useState('');
  const [category, setCategory] = useState('Uncategorized');
  const [newCategory, setNewCategory] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All categories');
  const [categoryDrafts, setCategoryDrafts] = useState<Record<string, string>>({});
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const replaceInputRef = useRef<HTMLInputElement | null>(null);
  const [replaceTarget, setReplaceTarget] = useState<BackgroundLibraryItem | null>(null);
  const [pendingDeleteItem, setPendingDeleteItem] = useState<BackgroundLibraryItem | null>(null);
  const categories = Array.from(new Set(items.map((item) => item.category))).sort((a, b) => a.localeCompare(b));
  const uploadCategoryOptions = Array.from(new Set([...categories, 'Uncategorized']));
  const visibleItems = categoryFilter === 'All categories'
    ? items
    : items.filter((item) => item.category === categoryFilter);
  const categoryCounts: Array<[string, number]> = [
    ['All categories', items.length],
    ...categories.map((value): [string, number] => [value, items.filter((item) => item.category === value).length]),
  ];

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const token = await getToken();
      if (!token) throw new Error('Sign in with the designated administrator account.');
      setItems(await apiGetAdminBackgrounds(token));
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load backgrounds.');
    } finally {
      setLoading(false);
    }
  }, [getToken]);

  useEffect(() => { void refresh(); }, [refresh]);

  const handleUpload = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!uploadFile) {
      setError('Choose an image before uploading.');
      return;
    }
    const selectedCategory = category === '__create__' ? newCategory.trim() : category.trim();
    if (!selectedCategory) {
      setError('Enter a name for the new category.');
      return;
    }
    setBusyId('new');
    setError('');
    setNotice('');
    try {
      const token = await getToken();
      if (!token) throw new Error('Sign in with the designated administrator account.');
      const created = await apiCreateBackground(token, {
        title: title.trim(),
        altText: altText.trim(),
        category: selectedCategory,
        imageBase64: await readFileAsDataUrl(uploadFile),
      });
      setItems((current) => [created, ...current]);
      setCategoryFilter(created.category);
      setTitle('');
      setAltText('');
      setCategory('Uncategorized');
      setNewCategory('');
      setUploadFile(null);
      if (uploadInputRef.current) uploadInputRef.current.value = '';
      setNotice('Background uploaded to R2. Publish it when it is ready for Studio.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not upload background.');
    } finally {
      setBusyId(null);
    }
  };

  const handlePublish = async (item: BackgroundLibraryItem) => {
    setBusyId(item.id);
    setError('');
    try {
      const token = await getToken();
      if (!token) throw new Error('Sign in with the designated administrator account.');
      const updated = await apiUpdateBackground(token, item.id, { published: !item.published });
      setItems((current) => current.map((entry) => entry.id === item.id ? updated : entry));
      setNotice(updated.published ? 'Background is now available in Studio.' : 'Background unpublished.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update background.');
    } finally {
      setBusyId(null);
    }
  };

  const handleReplace = async (file: File | undefined) => {
    if (!replaceTarget || !file) return;
    setBusyId(replaceTarget.id);
    setError('');
    try {
      const token = await getToken();
      if (!token) throw new Error('Sign in with the designated administrator account.');
      const updated = await apiReplaceBackground(token, replaceTarget.id, await readFileAsDataUrl(file));
      setItems((current) => current.map((entry) => entry.id === updated.id ? updated : entry));
      setNotice('Image replaced. Existing Studio cards keep the same library reference.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not replace background.');
    } finally {
      setBusyId(null);
      setReplaceTarget(null);
      if (replaceInputRef.current) replaceInputRef.current.value = '';
    }
  };

  const handleDelete = (item: BackgroundLibraryItem) => {
    setPendingDeleteItem(item);
  };

  const executeDeleteItem = async () => {
    if (!pendingDeleteItem) return;
    const item = pendingDeleteItem;
    setBusyId(item.id);
    setError('');
    try {
      const token = await getToken();
      if (!token) throw new Error('Sign in with the designated administrator account.');
      await apiDeleteBackground(token, item.id);
      setItems((current) => current.filter((entry) => entry.id !== item.id));
      setNotice('Background deleted.');
      setPendingDeleteItem(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete background.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-10">
      <header className="mb-7 flex flex-wrap items-end justify-between gap-4 border-b border-zinc-200 pb-5 dark:border-[#27272A]">
        <div>
          <p className="mb-1 flex items-center gap-2 text-xs font-medium text-zinc-500"><ImagePlus className="size-4" /> ADMIN · SHARED ASSETS</p>
          <h1 className="text-balance text-2xl font-semibold tracking-tight text-zinc-950 dark:text-white sm:text-3xl">Background Library</h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">Upload each image once to Cloudflare R2, then publish a stable LogToCard reference for everyone to use in Studio.</p>
        </div>
        <button type="button" onClick={() => void refresh()} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-zinc-200 px-3 text-sm font-medium text-zinc-800 hover:bg-zinc-50 dark:border-[#27272A] dark:text-zinc-200 dark:hover:bg-[#121215]"><RefreshCw className="size-4" /> Refresh</button>
      </header>

      <form onSubmit={(event) => void handleUpload(event)} className="mb-8 grid grid-cols-1 gap-3 rounded-2xl border border-zinc-200 bg-white p-4 sm:grid-cols-2 sm:p-5 dark:border-[#27272A] dark:bg-[#121215]">
        <div className="sm:col-span-2">
          <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">Add a shared background</h2>
          <p className="mt-1 text-xs leading-relaxed text-zinc-500">Only the designated administrator can upload and manage library images. Per-card uploads remain available in Studio.</p>
        </div>
        <label className="flex flex-col gap-1 text-xs font-medium text-zinc-700 dark:text-zinc-300">Display title
          <input required maxLength={72} value={title} onChange={(event) => setTitle(event.target.value)} className="min-h-10 rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-sm dark:border-[#27272A] dark:bg-[#09090B]" />
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-zinc-700 dark:text-zinc-300">Accessible image description
          <input required maxLength={160} value={altText} onChange={(event) => setAltText(event.target.value)} className="min-h-10 rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-sm dark:border-[#27272A] dark:bg-[#09090B]" />
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-zinc-700 dark:text-zinc-300">Category / folder
          <AppSelect
            aria-label="Category / folder"
            menuTitle="Category / folder"
            value={category}
            onChange={(event) => setCategory(event.target.value)}
            className="min-h-10 rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-sm dark:border-[#27272A] dark:bg-[#09090B]"
          >
            {uploadCategoryOptions.map((option) => (
              <option key={option} value={option}>{option}</option>
            ))}
            <option value="__create__">Create a new category…</option>
          </AppSelect>
        </label>
        {category === '__create__' && (
          <label className="flex flex-col gap-1 text-xs font-medium text-zinc-700 dark:text-zinc-300">New category name
            <input required maxLength={40} value={newCategory} onChange={(event) => setNewCategory(event.target.value)} placeholder="e.g. Studio textures" className="min-h-10 rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-sm dark:border-[#27272A] dark:bg-[#09090B]" />
          </label>
        )}
        <label className="sm:col-span-2 flex flex-col gap-1 text-xs font-medium text-zinc-700 dark:text-zinc-300">Image (PNG, JPEG, or WebP · max 3.5 MB)
          <input ref={uploadInputRef} required type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => setUploadFile(event.target.files?.[0] || null)} className="min-h-10 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-sm file:mr-3 file:rounded-md file:border-0 file:bg-zinc-200 file:px-2 file:py-1 file:text-xs dark:border-[#27272A] dark:bg-[#09090B] dark:file:bg-zinc-700" />
        </label>
        <div className="sm:col-span-2 flex justify-end">
          <button type="submit" disabled={busyId === 'new'} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-zinc-950 px-4 text-sm font-semibold text-white disabled:opacity-60 dark:bg-white dark:text-zinc-950">{busyId === 'new' ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />} Upload to R2</button>
        </div>
      </form>

      {error && <p role="alert" className="mb-4 rounded-lg border border-red-300 px-3 py-2 text-sm text-red-800 dark:border-red-900 dark:text-red-200">{error}</p>}
      {notice && <p role="status" className="mb-4 rounded-lg border border-zinc-200 px-3 py-2 text-sm text-zinc-700 dark:border-[#27272A] dark:text-zinc-200"><Check className="mr-2 inline size-4" />{notice}</p>}

      {loading ? <div className="flex items-center gap-2 py-10 text-sm text-zinc-500"><Loader2 className="size-4 animate-spin" /> Loading library…</div> : items.length === 0 ? <p className="rounded-xl border border-dashed border-zinc-300 p-8 text-center text-sm text-zinc-500 dark:border-[#27272A]">No backgrounds uploaded yet.</p> : (
        <>
        <div className="mb-4">
          <p className="mb-2 text-xs font-medium text-zinc-700 dark:text-zinc-300">Categories / folders</p>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Filter backgrounds by category">
            {categoryCounts.map(([value, count]) => (
              <button key={value} type="button" aria-pressed={categoryFilter === value} onClick={() => setCategoryFilter(value)} className={`inline-flex min-h-9 items-center gap-2 rounded-full border px-3 text-xs font-medium transition-colors ${categoryFilter === value ? 'border-zinc-950 bg-zinc-950 text-white dark:border-white dark:bg-white dark:text-zinc-950' : 'border-zinc-200 text-zinc-700 hover:bg-zinc-50 dark:border-[#27272A] dark:text-zinc-300 dark:hover:bg-[#09090B]'}`}>
                {value}<span className={`rounded-full px-1.5 py-0.5 text-[10px] ${categoryFilter === value ? 'bg-white/20 dark:bg-black/10' : 'bg-zinc-100 dark:bg-[#09090B]'}`}>{count}</span>
              </button>
            ))}
          </div>
          <p className="mt-3 text-sm font-semibold text-zinc-900 dark:text-white">
            {categoryFilter === 'All categories' ? 'All backgrounds' : categoryFilter}
            <span className="ml-2 text-xs font-normal text-zinc-500">{visibleItems.length} {visibleItems.length === 1 ? 'background' : 'backgrounds'}</span>
          </p>
        </div>
        {visibleItems.length === 0 ? <p className="rounded-xl border border-dashed border-zinc-300 p-8 text-center text-sm text-zinc-500 dark:border-[#27272A]">No backgrounds in this category.</p> : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {visibleItems.map((item) => (
            <article key={item.id} className="overflow-hidden rounded-2xl border border-zinc-200 bg-white dark:border-[#27272A] dark:bg-[#121215]">
              <img src={item.imageUrl} alt={item.altText} className="aspect-[16/9] w-full bg-zinc-100 object-cover dark:bg-[#09090B]" />
              <div className="flex flex-col gap-3 p-4">
                <div className="flex items-start justify-between gap-3"><div className="min-w-0"><h3 className="truncate text-sm font-semibold text-zinc-950 dark:text-white">{item.title}</h3><p className="mt-1 text-xs text-zinc-500">{item.altText}</p></div><span className={`shrink-0 rounded-full px-2 py-1 text-[11px] font-medium ${item.published ? 'bg-zinc-950 text-white dark:bg-white dark:text-zinc-950' : 'bg-zinc-100 text-zinc-600 dark:bg-[#09090B] dark:text-zinc-400'}`}>{item.published ? 'Published' : 'Draft'}</span></div>
                <div className="flex gap-2">
                  <label className="flex min-w-0 flex-1 flex-col gap-1 text-[11px] font-medium text-zinc-600 dark:text-zinc-400">Category
                    <input maxLength={40} value={categoryDrafts[item.id] ?? item.category} onChange={(event) => setCategoryDrafts((current) => ({ ...current, [item.id]: event.target.value }))} className="min-h-9 rounded-lg border border-zinc-200 bg-zinc-50 px-2 text-xs dark:border-[#27272A] dark:bg-[#09090B]" />
                  </label>
                  <button type="button" disabled={busyId === item.id || (categoryDrafts[item.id] ?? item.category).trim() === item.category} onClick={async () => {
                    setBusyId(item.id);
                    setError('');
                    try {
                      const token = await getToken();
                      if (!token) throw new Error('Sign in with the designated administrator account.');
                      const updated = await apiUpdateBackground(token, item.id, { category: (categoryDrafts[item.id] ?? item.category).trim() });
                      setItems((current) => current.map((entry) => entry.id === item.id ? updated : entry));
                      setCategoryDrafts((current) => { const next = { ...current }; delete next[item.id]; return next; });
                      setNotice('Background category updated.');
                    } catch (err) {
                      setError(err instanceof Error ? err.message : 'Could not update category.');
                    } finally {
                      setBusyId(null);
                    }
                  }} className="mt-4 min-h-9 rounded-lg border border-zinc-200 px-3 text-xs font-medium text-zinc-700 disabled:opacity-50 dark:border-[#27272A] dark:text-zinc-300">Save</button>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button type="button" disabled={busyId === item.id} onClick={() => void handlePublish(item)} className="inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border border-zinc-200 px-2 text-xs font-medium text-zinc-800 hover:bg-zinc-50 disabled:opacity-50 dark:border-[#27272A] dark:text-zinc-200 dark:hover:bg-[#09090B]">{item.published ? <EyeOff className="size-4" /> : <Eye className="size-4" />}{item.published ? 'Unpublish' : 'Publish'}</button>
                  <button type="button" disabled={busyId === item.id} onClick={() => { setReplaceTarget(item); replaceInputRef.current?.click(); }} className="inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border border-zinc-200 px-2 text-xs font-medium text-zinc-800 hover:bg-zinc-50 disabled:opacity-50 dark:border-[#27272A] dark:text-zinc-200 dark:hover:bg-[#09090B]"><RefreshCw className="size-4" /> Replace</button>
                  <button type="button" disabled={busyId === item.id} onClick={() => void handleDelete(item)} aria-label={`Delete ${item.title}`} className="inline-flex min-h-9 items-center justify-center rounded-lg border border-zinc-200 px-3 text-xs text-zinc-600 hover:bg-zinc-50 disabled:opacity-50 dark:border-[#27272A] dark:text-zinc-300 dark:hover:bg-[#09090B]"><Trash2 className="size-4" /></button>
                </div>
              </div>
            </article>
          ))}
        </div>
        )}
        </>
      )}
      <input ref={replaceInputRef} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" aria-label="Choose replacement background image" onChange={(event) => void handleReplace(event.target.files?.[0])} />
      <ConfirmDialog
        open={Boolean(pendingDeleteItem)}
        title="Delete background"
        description={
          pendingDeleteItem
            ? `Delete “${pendingDeleteItem.title}” from the Background Library? Cards using it will no longer display the image.`
            : ''
        }
        confirmLabel="Delete background"
        tone="danger"
        busy={Boolean(pendingDeleteItem && busyId === pendingDeleteItem.id)}
        onConfirm={() => void executeDeleteItem()}
        onCancel={() => setPendingDeleteItem(null)}
      />
    </section>
  );
};
