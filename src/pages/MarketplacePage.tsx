import React, { useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, Loader2, Sparkles, Store, Trash2, User } from 'lucide-react';
import { CardPreview } from '../components/CardPreview';
import { ConfirmDialog } from '../components/ConfirmDialog';
import {
  apiDeleteTemplate,
  apiGetMarketplaceTemplates,
  apiTrackTemplateInstall,
} from '../services/cardRepository';
import {
  CARD_TEMPLATES,
  CardState,
  CardTemplate,
  CommunityTemplate,
} from '../types/card';

const MARKETPLACE_CATEGORIES = [
  'Community',
  'Announcement',
  'Greeting',
  'Editorial',
  'Engineering',
  'Product',
  'Milestone',
  'Social',
  'Education',
  'Quote',
  'Event',
  'Minimal',
  'Bold',
  'Typography',
  'Photographic',
  'Editorial Style',
  'Geometric',
];

interface MarketplacePageProps {
  currentUserId?: string | null;
  serverToken?: string | null;
  onUseTemplate: (templateCard: Partial<CardState>) => void;
  onOpenCreatorProfile: (username: string) => void;
}

export const MarketplacePage: React.FC<MarketplacePageProps> = ({
  currentUserId,
  serverToken,
  onUseTemplate,
  onOpenCreatorProfile,
}) => {
  const [communityTemplates, setCommunityTemplates] = useState<CommunityTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [category, setCategory] = useState<string>('All');
  const [actionNotice, setActionNotice] = useState('');
  const [actionError, setActionError] = useState('');
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDeleteTemplate, setConfirmDeleteTemplate] = useState<CommunityTemplate | null>(null);

  useEffect(() => {
    apiGetMarketplaceTemplates()
      .then((list) => setCommunityTemplates(list))
      .catch(() => setCommunityTemplates([]))
      .finally(() => setLoading(false));
  }, []);

  const categories = useMemo(() => {
    const set = new Set<string>(['All', 'Featured', ...MARKETPLACE_CATEGORIES]);
    CARD_TEMPLATES.forEach((t) => set.add(t.category));
    communityTemplates.forEach((t) => set.add(t.category));
    return Array.from(set);
  }, [communityTemplates]);

  const filteredBuiltIn = useMemo(() => {
    if (category === 'Community') return [];
    if (category === 'All' || category === 'Featured') return CARD_TEMPLATES;
    return CARD_TEMPLATES.filter((t) => t.category === category);
  }, [category]);

  const filteredCommunity = useMemo(() => {
    if (category === 'Featured') return [];
    if (category === 'All' || category === 'Community') return communityTemplates;
    return communityTemplates.filter((t) => t.category === category);
  }, [category, communityTemplates]);

  const handleUseBuiltIn = (tpl: CardTemplate) => {
    onUseTemplate({
      quote: tpl.quote,
      author: tpl.author,
      theme: tpl.theme,
      font: tpl.font,
      aspectRatio: tpl.aspectRatio,
      mode: tpl.mode,
      modeMeta: tpl.modeMeta,
      imageMedia: tpl.imageMedia,
      textLayers: tpl.textLayers || [],
      shapes: tpl.shapes || [],
      layout: tpl.layout,
    });
  };

  const handleUseCommunity = (tpl: CommunityTemplate) => {
    void apiTrackTemplateInstall(tpl.id)
      .then((updated) => {
        setCommunityTemplates((prev) =>
          prev.map((item) => (item.id === updated.id ? updated : item))
        );
      })
      .catch(() => {});

    onUseTemplate({
      quote: tpl.cardState.quote,
      author: tpl.cardState.author,
      theme: tpl.cardState.theme,
      font: tpl.cardState.font,
      aspectRatio: tpl.cardState.aspectRatio,
      customDimensions: tpl.cardState.customDimensions,
      mode: tpl.cardState.mode,
      modeMeta: tpl.cardState.modeMeta,
      imageMedia: tpl.cardState.imageMedia,
      textLayers: tpl.cardState.textLayers || [],
      shapes: tpl.cardState.shapes || [],
      layout: tpl.cardState.layout,
    });
  };

  const handleDeleteTemplate = (template: CommunityTemplate) => {
    if (!serverToken) return;
    setConfirmDeleteTemplate(template);
  };

  const confirmExecuteDeleteTemplate = async () => {
    if (!serverToken || !confirmDeleteTemplate) return;
    const template = confirmDeleteTemplate;
    setDeletingId(template.id);
    setActionError('');
    try {
      await apiDeleteTemplate(serverToken, template.id);
      setCommunityTemplates((current) => current.filter((item) => item.id !== template.id));
      setActionNotice('Your marketplace template was deleted.');
      setConfirmDeleteTemplate(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not delete template.');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <section className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-12">
      <div className="mb-6 sm:mb-8 flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-zinc-200 pb-5 dark:border-[#27272A]">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 mb-1">
            <Store className="h-3.5 w-3.5" />
            <span>Template Marketplace</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-zinc-950 dark:text-[#FAFAFA]">
            Ready-Made &amp; Community Templates
          </h1>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
            Browse curated Studio presets and templates published by creators. Launch any design directly in your Studio.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-xl border border-zinc-200/80 liquid-glass-bar p-1 dark:border-white/10">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`min-h-[34px] rounded-lg px-3 py-1 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                category === cat
                  ? 'bg-zinc-950 text-white shadow-sm dark:bg-white dark:text-[#09090B]'
                  : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {actionError && <p role="alert" className="mb-4 text-sm text-red-700 dark:text-red-300">{actionError}</p>}
      {actionNotice && <p role="status" className="mb-4 text-sm text-zinc-600 dark:text-zinc-300">{actionNotice}</p>}

      {/* Community Marketplace Section */}
      {category !== 'Featured' && (
        <div className="mb-10">
          <div className="mb-4 flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-zinc-950 dark:text-[#FAFAFA]">
              Community Published ({filteredCommunity.length})
            </h2>
            <span className="text-xs text-zinc-500">
              Publish your own template from inside the Card Studio
            </span>
          </div>

          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {Array.from({ length: 3 }).map((_, idx) => (
                <div
                  key={idx}
                  className="rounded-2xl border liquid-glass p-4 space-y-3.5 animate-pulse"
                >
                  <div className="aspect-square w-full rounded-xl bg-zinc-200/70 dark:bg-white/5" />
                  <div className="h-4 w-36 rounded bg-zinc-200/70 dark:bg-white/10" />
                  <div className="h-3 w-24 rounded bg-zinc-200/70 dark:bg-white/10" />
                </div>
              ))}
            </div>
          ) : filteredCommunity.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-zinc-300/80 liquid-glass-subtle p-8 text-center text-xs text-zinc-500 dark:border-white/15">
              No community templates published in this category yet.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {filteredCommunity.map((tpl) => (
                <article
                  key={tpl.id}
                  className="motion-interactive-card min-w-0 overflow-hidden rounded-2xl border liquid-glass p-4 flex flex-col justify-between gap-3.5"
                >
                  <CardPreview
                    pulseKey={0}
                    interactiveLinks
                    attributionHref={`/@${encodeURIComponent(tpl.authorUsername)}`}
                    card={{
                      quote: tpl.cardState.quote,
                      author: tpl.cardState.author,
                      theme: tpl.cardState.theme,
                      font: tpl.cardState.font,
                      aspectRatio: tpl.cardState.aspectRatio,
                      customDimensions: tpl.cardState.customDimensions,
                      mode: tpl.cardState.mode,
                      modeMeta: tpl.cardState.modeMeta,
                      imageMedia: tpl.cardState.imageMedia,
                      textLayers: tpl.cardState.textLayers,
                      shapes: tpl.cardState.shapes,
                      showWatermark: true,
                      layout: tpl.cardState.layout,
                    }}
                  />

                  <div className="min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-zinc-950 dark:text-white truncate">
                        {tpl.name}
                      </h3>
                      <span className="font-mono text-[11px] text-zinc-500 shrink-0 tabular-nums">
                        {tpl.installCount} uses
                      </span>
                    </div>
                    {tpl.description && (
                      <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400 line-clamp-2">
                        {tpl.description}
                      </p>
                    )}
                    <div className="mt-2 flex items-center justify-between gap-2 text-xs text-zinc-500">
                      <button
                        type="button"
                        onClick={() => onOpenCreatorProfile(tpl.authorUsername)}
                        className="inline-flex items-center gap-1 hover:text-zinc-950 dark:hover:text-white cursor-pointer truncate"
                      >
                        <User className="h-3 w-3" />@{tpl.authorUsername}
                      </button>
                      <div className="flex items-center gap-1.5">
                        {serverToken && currentUserId === tpl.authorId && (
                          <button
                            type="button"
                            disabled={deletingId === tpl.id}
                            onClick={() => void handleDeleteTemplate(tpl)}
                            aria-label={`Delete your template ${tpl.name}`}
                            className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-zinc-200 px-2 text-[11px] font-medium text-zinc-600 hover:text-red-700 disabled:opacity-50 dark:border-[#27272A] dark:text-zinc-300 dark:hover:text-red-300"
                          >
                            <Trash2 className="size-3.5" />
                            {deletingId === tpl.id ? 'Deleting' : 'Delete'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleUseCommunity(tpl)}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#09090B] px-3 py-1.5 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 cursor-pointer whitespace-nowrap"
                        >
                          Use in Studio
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Featured Studio Presets */}
      {filteredBuiltIn.length > 0 && (
        <div>
          <div className="mb-4 flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-zinc-500" />
            <h2 className="text-sm font-semibold text-zinc-950 dark:text-[#FAFAFA]">
              Featured Studio Templates ({filteredBuiltIn.length})
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {filteredBuiltIn.map((tpl) => (
              <article
                key={tpl.id}
                className="motion-interactive-card min-w-0 overflow-hidden rounded-2xl border liquid-glass p-4 flex flex-col justify-between gap-3.5"
              >
                <CardPreview
                  pulseKey={0}
                  interactiveLinks
                  attributionHref={tpl.modeMeta?.ctaUrl || '/studio'}
                  card={{
                    quote: tpl.quote,
                    author: tpl.author,
                    theme: tpl.theme,
                    font: tpl.font,
                    aspectRatio: tpl.aspectRatio,
                    mode: tpl.mode,
                    modeMeta: tpl.modeMeta,
                    imageMedia: tpl.imageMedia,
                    textLayers: tpl.textLayers,
                    shapes: tpl.shapes,
                    showWatermark: true,
                    layout: tpl.layout,
                  }}
                />

                <div className="flex items-center justify-between gap-2 pt-1">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-zinc-950 dark:text-white truncate">
                      {tpl.name}
                    </div>
                    <div className="text-xs text-zinc-500">
                      {tpl.category} · {tpl.aspectRatio}
                      {tpl.isPro ? ' · Pro' : ''}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleUseBuiltIn(tpl)}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#09090B] px-3 py-1.5 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Use in Studio
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </article>
            ))}
          </div>
        </div>
      )}
      <ConfirmDialog
        open={Boolean(confirmDeleteTemplate)}
        title="Delete template"
        description={
          confirmDeleteTemplate
            ? `Delete “${confirmDeleteTemplate.name}” from the marketplace?`
            : ''
        }
        confirmLabel="Delete template"
        tone="danger"
        busy={Boolean(confirmDeleteTemplate && deletingId === confirmDeleteTemplate.id)}
        onConfirm={() => void confirmExecuteDeleteTemplate()}
        onCancel={() => setConfirmDeleteTemplate(null)}
      />
    </section>
  );
};
