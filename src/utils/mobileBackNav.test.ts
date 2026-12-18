import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  EXIT_BACK_DOUBLE_PRESS_WINDOW_MS,
  popTabHistory,
  pushTabHistory,
  resolveMobileBackAction,
} from './mobileBackNav';

describe('mobileBackNav priority and tab history', () => {
  it('Step 1 prioritizes closing open modals over drawer, tab navigation, or exit', () => {
    const action = resolveMobileBackAction({
      hasOpenModal: true,
      isMobileDrawerOpen: true,
      hasLedgerDrilldown: true,
      activeTab: 'invoices',
      tabHistory: ['dashboard'],
      nowMs: 5000,
      lastDashboardBackPressMs: 4500,
    });
    assert.deepEqual(action, { step: 'CLOSE_MODAL' });
  });

  it('Step 2 closes the mobile sidebar drawer when no modal is open', () => {
    const action = resolveMobileBackAction({
      hasOpenModal: false,
      isMobileDrawerOpen: true,
      hasLedgerDrilldown: false,
      activeTab: 'purchases',
      tabHistory: ['dashboard'],
      nowMs: 5000,
      lastDashboardBackPressMs: null,
    });
    assert.deepEqual(action, { step: 'CLOSE_DRAWER' });
  });

  it('Step 3 clears ledger drilldown before leaving ledger tab, then pops tab history back to dashboard', () => {
    const clearDrill = resolveMobileBackAction({
      hasOpenModal: false,
      isMobileDrawerOpen: false,
      hasLedgerDrilldown: true,
      activeTab: 'ledger',
      tabHistory: ['dashboard', 'parties'],
      nowMs: 5000,
      lastDashboardBackPressMs: null,
    });
    assert.deepEqual(clearDrill, { step: 'CLEAR_LEDGER_DRILLDOWN' });

    const backToParties = resolveMobileBackAction({
      hasOpenModal: false,
      isMobileDrawerOpen: false,
      hasLedgerDrilldown: false,
      activeTab: 'ledger',
      tabHistory: ['dashboard', 'parties'],
      nowMs: 5100,
      lastDashboardBackPressMs: null,
    });
    assert.deepEqual(backToParties, {
      step: 'NAVIGATE_BACK_TAB',
      targetTab: 'parties',
      nextHistory: ['dashboard'],
    });

    const backToDashboard = resolveMobileBackAction({
      hasOpenModal: false,
      isMobileDrawerOpen: false,
      hasLedgerDrilldown: false,
      activeTab: 'parties',
      tabHistory: ['dashboard'],
      nowMs: 5200,
      lastDashboardBackPressMs: null,
    });
    assert.deepEqual(backToDashboard, {
      step: 'NAVIGATE_BACK_TAB',
      targetTab: 'dashboard',
      nextHistory: [],
    });
  });

  it('Step 4 requires double-back within 2000ms on dashboard before exiting', () => {
    const firstPress = resolveMobileBackAction({
      hasOpenModal: false,
      isMobileDrawerOpen: false,
      activeTab: 'dashboard',
      tabHistory: [],
      nowMs: 10_000,
      lastDashboardBackPressMs: null,
    });
    assert.deepEqual(firstPress, {
      step: 'SHOW_EXIT_TOAST',
      nextLastBackPressMs: 10_000,
    });

    const secondPressTooLate = resolveMobileBackAction({
      hasOpenModal: false,
      isMobileDrawerOpen: false,
      activeTab: 'dashboard',
      tabHistory: [],
      nowMs: 10_000 + EXIT_BACK_DOUBLE_PRESS_WINDOW_MS + 1,
      lastDashboardBackPressMs: 10_000,
    });
    assert.deepEqual(secondPressTooLate, {
      step: 'SHOW_EXIT_TOAST',
      nextLastBackPressMs: 12_001,
    });

    const secondPressWithinWindow = resolveMobileBackAction({
      hasOpenModal: false,
      isMobileDrawerOpen: false,
      activeTab: 'dashboard',
      tabHistory: [],
      nowMs: 10_000 + EXIT_BACK_DOUBLE_PRESS_WINDOW_MS - 200,
      lastDashboardBackPressMs: 10_000,
    });
    assert.deepEqual(secondPressWithinWindow, { step: 'EXIT_APP' });
  });

  it('pushTabHistory and popTabHistory deduplicate and reset on dashboard', () => {
    let hist: string[] = [];
    hist = pushTabHistory(hist, 'dashboard', 'invoices');
    hist = pushTabHistory(hist, 'invoices', 'invoices');
    hist = pushTabHistory(hist, 'invoices', 'vouchers');
    assert.deepEqual(hist, ['dashboard', 'invoices']);

    const popped = popTabHistory(hist, 'vouchers');
    assert.deepEqual(popped, { targetTab: 'invoices', nextHistory: ['dashboard'] });

    const reset = pushTabHistory(hist, 'vouchers', 'dashboard');
    assert.deepEqual(reset, []);
  });
});
