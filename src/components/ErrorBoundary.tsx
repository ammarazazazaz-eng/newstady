import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import i18n from '../lib/i18n';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    let readable = error.message || 'An unexpected error occurred.';
    try {
      const parsed = JSON.parse(error.message) as { error?: string; operationType?: string; path?: string };
      if (parsed.error) {
        readable = `${parsed.error}${parsed.path ? ` (${parsed.operationType || 'access'} on ${parsed.path})` : ''}`;
      }
    } catch {
      // keep raw message
    }
    return { hasError: true, message: readable };
  }

  render() {
    if (this.state.hasError) {
      const title = i18n.isInitialized ? i18n.t('common.errorTitle') : 'Something interrupted this view';
      const reloadLabel = i18n.isInitialized ? i18n.t('common.refresh') : 'Reload Application';

      return (
        <div className="min-h-screen flex items-center justify-center bg-[#F6F7FF] dark:bg-[#101322] p-6">
          <div className="max-w-md w-full bg-white dark:bg-[#161A30] border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4 shadow-xl">
            <div className="flex items-center gap-3 text-[#FFB547]">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">{title}</h2>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{this.state.message}</p>
            <button
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-xl bg-[#725CFF] text-white hover:bg-[#5e48eb] transition-colors"
            >
              <RefreshCw className="w-4 h-4" />
              <span>{reloadLabel}</span>
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
