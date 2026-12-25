import { useEffect, useState, useCallback } from 'react';
import { motion } from 'framer-motion';
import {
  LayoutDashboard,
  Layers,
  FileText,
  GitBranch,
  Search,
  RefreshCw,
  WifiOff,
  AlertCircle,
} from 'lucide-react';
import { BrandMark } from '../BrandMark';
import { CommandPalette } from './CommandPalette';
import {
  SYNC_EVENT,
  flushSyncQueue,
  getOutboxCount,
  type SyncStatusDetail,
} from '../../lib/idb';

interface NavItem {
  id: 'dashboard' | 'review' | 'notes' | 'graph';
  label: string;
  href: string;
  icon: typeof LayoutDashboard;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', href: '/', icon: LayoutDashboard },
  { id: 'review', label: 'Review', href: '/review/all', icon: Layers },
  { id: 'notes', label: 'Notes', href: '/notes', icon: FileText },
  { id: 'graph', label: 'Graph', href: '/graph', icon: GitBranch },
];

export interface AppChromeProps {
  activePath: string;
}

function resolveActiveId(path: string): NavItem['id'] {
  if (path.startsWith('/review')) return 'review';
  if (path.startsWith('/notes') || path.startsWith('/decks')) return 'notes';
  if (path.startsWith('/graph')) return 'graph';
  return 'dashboard';
}

export function AppChrome({ activePath }: AppChromeProps) {
  const activeId = resolveActiveId(activePath);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [syncState, setSyncState] = useState<SyncStatusDetail>({
    state: 'synced',
    pending: 0,
  });

  const runSync = useCallback(async () => {
    await flushSyncQueue();
  }, []);

  useEffect(() => {
    let mounted = true;
    const init = async () => {
      const pending = await getOutboxCount();
      if (!mounted) return;
      setSyncState({
        state: navigator.onLine ? (pending > 0 ? 'syncing' : 'synced') : 'offline',
        pending,
      });
      if (navigator.onLine && pending > 0) {
        await flushSyncQueue();
      }
    };
    init();

    const handleSyncEvent = (event: Event) => {
      const custom = event as CustomEvent<SyncStatusDetail>;
      if (mounted && custom.detail) {
        setSyncState(custom.detail);
      }
    };

    const handleOnline = () => {
      flushSyncQueue();
    };

    const handleOffline = async () => {
      const pending = await getOutboxCount();
      setSyncState({ state: 'offline', pending });
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    };

    window.addEventListener(SYNC_EVENT, handleSyncEvent);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      mounted = false;
      window.removeEventListener(SYNC_EVENT, handleSyncEvent);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const syncLabel =
    syncState.state === 'syncing'
      ? 'Syncing...'
      : syncState.state === 'offline'
        ? syncState.pending > 0
          ? `Offline · ${syncState.pending} queued`
          : 'Offline'
        : syncState.state === 'error'
          ? 'Sync retry'
          : syncState.pending > 0
            ? `${syncState.pending} queued`
            : 'Synced';

  const statusColorClass =
    syncState.state === 'offline'
      ? 'text-[#BF8250]'
      : syncState.state === 'error'
        ? 'text-[#DC5367]'
        : syncState.state === 'syncing'
          ? 'text-[#C9A694]'
          : 'text-[#5D9B81]';

  return (
    <>
      <aside
        className="hidden md:flex fixed inset-y-0 left-0 z-30 flex-col w-[220px] glass-surface border-y-0 border-l-0 border-r border-white/[0.07] px-5 py-6"
        aria-label="Primary navigation"
      >
        <a
          href="/"
          className="flex items-center gap-3 pb-6 mb-6 border-b border-[#241216] group"
        >
          <BrandMark className="w-7 h-7 shrink-0" />
          <div className="min-w-0">
            <span className="font-editorial text-[22px] leading-none tracking-[-0.02em] text-[#F2EAE5] block">
              Recall<em className="italic text-[#C9A694]">OS</em>
            </span>
          </div>
        </a>

        <nav className="flex flex-col gap-1.5 flex-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeId === item.id;
            return (
              <a
                key={item.id}
                href={item.href}
                aria-current={isActive ? 'page' : undefined}
                className={`relative flex items-center gap-3 px-3 py-2.5 min-h-[42px] text-[13.5px] rounded-[4px] transition-colors duration-200 ${
                  isActive
                    ? 'text-[#F2EAE5] bg-[#160B0E]/80'
                    : 'text-[#9A898C] hover:text-[#F2EAE5] hover:bg-[#140A0D]/50'
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId="nav-active-rule"
                    className="absolute left-0 top-2 bottom-2 w-[2px] bg-[#991732]"
                    transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
                    aria-hidden="true"
                  />
                )}
                <Icon
                  className={`w-[16px] h-[16px] shrink-0 ${
                    isActive ? 'text-[#C9A694]' : 'text-[#88767A]'
                  }`}
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
                <span>{item.label}</span>
              </a>
            );
          })}
        </nav>

        <div className="pt-4 mt-4 border-t border-[#241216] flex flex-col gap-2">
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            className="flex items-center justify-between gap-2 w-full px-3 py-2.5 min-h-[40px] rounded-[4px] border border-[#241216] bg-[#0B0607] text-[12.5px] text-[#9A898C] hover:text-[#F2EAE5] hover:border-[#331920] transition-colors duration-200"
            aria-label="Open command palette"
          >
            <span className="flex items-center gap-2">
              <Search className="w-3.5 h-3.5 text-[#88767A]" strokeWidth={1.5} aria-hidden="true" />
              <span>Command</span>
            </span>
            <kbd className="tabular text-[11px] text-[#C9A694] border border-[#331920] px-1.5 py-0.5 rounded-[2px]">
              ⌘K
            </kbd>
          </button>

          <button
            type="button"
            onClick={runSync}
            disabled={syncState.state === 'syncing'}
            className="flex items-center justify-between gap-2 w-full px-3 py-2 min-h-[38px] rounded-[4px] text-[12px] text-[#9A898C] hover:text-[#F2EAE5] hover:bg-[#140A0D]/60 transition-colors duration-200"
            title="Sync local queue with database"
          >
            <span className="flex items-center gap-2 min-w-0">
              {syncState.state === 'offline' ? (
                <WifiOff className={`w-3.5 h-3.5 shrink-0 ${statusColorClass}`} strokeWidth={1.5} aria-hidden="true" />
              ) : syncState.state === 'error' ? (
                <AlertCircle className={`w-3.5 h-3.5 shrink-0 ${statusColorClass}`} strokeWidth={1.5} aria-hidden="true" />
              ) : (
                <RefreshCw
                  className={`w-3.5 h-3.5 shrink-0 ${statusColorClass} ${
                    syncState.state === 'syncing' ? 'animate-spin' : ''
                  }`}
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
              )}
              <span className={`truncate tabular text-[11.5px] ${statusColorClass}`}>
                {syncLabel}
              </span>
            </span>
          </button>
        </div>
      </aside>

      {/* Mobile bottom navigation bar */}
      <nav
        className="md:hidden fixed bottom-0 inset-x-0 z-30 glass-surface border-x-0 border-b-0 border-t border-white/[0.08] px-2 pb-[env(safe-area-inset-bottom)]"
        aria-label="Mobile navigation"
      >
        <div className="grid grid-cols-5 h-[62px] items-center">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeId === item.id;
            return (
              <a
                key={item.id}
                href={item.href}
                aria-current={isActive ? 'page' : undefined}
                className={`relative flex flex-col items-center justify-center gap-1 min-h-[44px] text-[11px] transition-colors ${
                  isActive ? 'text-[#F2EAE5]' : 'text-[#88767A]'
                }`}
              >
                {isActive && (
                  <span
                    className="absolute top-0 left-3 right-3 h-[2px] bg-[#991732]"
                    aria-hidden="true"
                  />
                )}
                <Icon
                  className={`w-[18px] h-[18px] ${isActive ? 'text-[#C9A694]' : 'text-[#88767A]'}`}
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
                <span>{item.label}</span>
              </a>
            );
          })}
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            className="flex flex-col items-center justify-center gap-1 min-h-[44px] text-[11px] text-[#88767A] active:text-[#F2EAE5]"
            aria-label="Open search and commands"
          >
            <Search className="w-[18px] h-[18px]" strokeWidth={1.5} aria-hidden="true" />
            <span>Search</span>
          </button>
        </div>
      </nav>

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        onTriggerSync={runSync}
      />
    </>
  );
}
