export const EXIT_BACK_DOUBLE_PRESS_WINDOW_MS = 2000;

export function pushTabHistory<T extends string>(
  history: readonly T[],
  prevTab: T,
  nextTab: T,
  dashboardTab: T = 'dashboard' as T,
  maxLength = 25
): T[] {
  if (nextTab === dashboardTab) {
    return [];
  }
  if (!prevTab || prevTab === nextTab) {
    return [...history];
  }
  const filtered = history[history.length - 1] === prevTab ? [...history] : [...history, prevTab];
  if (filtered.length > maxLength) {
    return filtered.slice(filtered.length - maxLength);
  }
  return filtered;
}

export function popTabHistory<T extends string>(
  history: readonly T[],
  currentTab: T,
  dashboardTab: T = 'dashboard' as T
): { targetTab: T; nextHistory: T[] } {
  const copy = [...history];
  while (copy.length > 0) {
    const candidate = copy.pop()!;
    if (candidate && candidate !== currentTab) {
      return {
        targetTab: candidate,
        nextHistory: candidate === dashboardTab ? [] : copy,
      };
    }
  }
  return {
    targetTab: dashboardTab,
    nextHistory: [],
  };
}

export interface MobileBackResolveInput<T extends string = string> {
  hasOpenModal: boolean;
  isMobileDrawerOpen: boolean;
  hasLedgerDrilldown?: boolean;
  activeTab: T;
  tabHistory: readonly T[];
  nowMs: number;
  lastDashboardBackPressMs: number | null;
  doubleBackWindowMs?: number;
  dashboardTab?: T;
}

export type MobileBackAction<T extends string = string> =
  | { step: 'CLOSE_MODAL' }
  | { step: 'CLOSE_DRAWER' }
  | { step: 'CLEAR_LEDGER_DRILLDOWN' }
  | { step: 'NAVIGATE_BACK_TAB'; targetTab: T; nextHistory: T[] }
  | { step: 'SHOW_EXIT_TOAST'; nextLastBackPressMs: number }
  | { step: 'EXIT_APP' };

export function resolveMobileBackAction<T extends string = string>(
  input: MobileBackResolveInput<T>
): MobileBackAction<T> {
  const dashboardTab = (input.dashboardTab ?? 'dashboard') as T;
  const windowMs = input.doubleBackWindowMs ?? EXIT_BACK_DOUBLE_PRESS_WINDOW_MS;

  // Step 1: Close topmost modal/form/dialog first
  if (input.hasOpenModal) {
    return { step: 'CLOSE_MODAL' };
  }

  // Step 2: Close open mobile sidebar drawer
  if (input.isMobileDrawerOpen) {
    return { step: 'CLOSE_DRAWER' };
  }

  // Step 3a: Clear ledger drilldown detail before leaving ledger tab
  if (input.hasLedgerDrilldown) {
    return { step: 'CLEAR_LEDGER_DRILLDOWN' };
  }

  // Step 3b: Navigate back to previous tab or dashboard
  if (input.activeTab !== dashboardTab) {
    const { targetTab, nextHistory } = popTabHistory(input.tabHistory, input.activeTab, dashboardTab);
    return {
      step: 'NAVIGATE_BACK_TAB',
      targetTab,
      nextHistory,
    };
  }

  // Step 4: On dashboard with no open modals/drawer -> require double-back within 2 seconds
  if (
    input.lastDashboardBackPressMs !== null &&
    input.nowMs - input.lastDashboardBackPressMs >= 0 &&
    input.nowMs - input.lastDashboardBackPressMs <= windowMs
  ) {
    return { step: 'EXIT_APP' };
  }

  return {
    step: 'SHOW_EXIT_TOAST',
    nextLastBackPressMs: input.nowMs,
  };
}
