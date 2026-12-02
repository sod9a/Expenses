import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useFinance } from '@/context/FinanceContext';
import { TransactionRow } from '@/components/TransactionRow';
import { ModalSheet } from '@/components/modals/ModalSheet';
import type { CardColor, CardKind, CreditCard, PageId, Transaction, WalletTabId } from '@/types/finance';
import { getCategoryMeta } from '@/utils/categories';
import { formatCurrency, formatMonthYear, getTransferToCardId, haptic, isTransferTx, shiftMonth, toMonthKey } from '@/utils/format';

interface DashboardPageProps {
  onNavigate: (page: PageId, walletTab?: WalletTabId) => void;
  onInspectTx: (tx: Transaction) => void;
  onDeleteTx: (tx: Transaction) => void;
  onOpenCardModal: (card?: CreditCard | null, defaultKind?: CardKind) => void;
  onOpenPayCardModal: (cardId: string) => void;
  onOpenTransfer: (fromCardId?: string | null) => void;
}

interface DeckSlide {
  id: string;
  isVirtualMain?: boolean;
  card?: CreditCard;
  kind: CardKind;
  name: string;
  subtitle: string;
  color: CardColor;
  primaryValue: number;
  primaryTag?: string;
  leftLabel: string;
  leftValue: number;
  rightLabel: string;
  rightValue: number;
}

function formatNumberOnly(n: number): string {
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(Math.abs(n));
}

export function DashboardPage({
  onNavigate,
  onInspectTx,
  onDeleteTx,
  onOpenCardModal,
  onOpenPayCardModal,
  onOpenTransfer
}: DashboardPageProps) {
  const {
    transactions,
    settings,
    debitCards,
    creditCards,
    activeHomeCardId,
    setActiveHomeCardId,
    isCreditTx,
    getCardColor,
    getCardLimit,
    getCardDueDay,
    getCardOutstanding,
    getCreditCardMonthSpent,
    getDebitCardMonthStats,
    totalDebitBalance,
    totalCardDebt,
    totalSavings,
    totalLoansRemaining,
    getCardNameById,
    toggleBalanceHidden
  } = useFinance();

  const now = new Date();
  const [selectedYear, setSelectedYear] = useState(now.getFullYear());
  const [selectedMonth, setSelectedMonth] = useState(now.getMonth());
  const [catOpen, setCatOpen] = useState(() => localStorage.getItem('swCategoryOpen') === 'true');
  const [recentScope, setRecentScope] = useState<'card' | 'all'>('card');
  const [manageSheetOpen, setManageSheetOpen] = useState(false);

  // Swipe gesture state
  const [dragX, setDragX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const touchStartRef = useRef<{ x: number; y: number; lockedAxis: 'x' | 'y' | null } | null>(null);

  const currency = settings.currency;
  const hidden = Boolean(settings.balanceHidden);
  const mask = (val: string) => (hidden ? '••••••' : val);

  const monthKey = toMonthKey(selectedYear, selectedMonth);
  const currentMonthKey = toMonthKey(now.getFullYear(), now.getMonth());
  const isCurrentMonth = monthKey === currentMonthKey;

  const { monthTxs, totalIncome, cashOutflow, totalExpense, overallBalance, categoryBreakdown } = useMemo(() => {
    const calcCashNet = (list: Transaction[]) => {
      const inc = list
        .filter((t) => t.type === 'income')
        .reduce((s, t) => s + (Number(t.amount) || 0), 0);
      const cashExp = list
        .filter(
          (t) =>
            t.type === 'expense' &&
            !isCreditTx(t) &&
            t.paymentMethod !== 'mykasih' &&
            t.category !== 'Credit Card Payment' &&
            !isTransferTx(t)
        )
        .reduce((s, t) => s + (Number(t.amount) || 0), 0);
      const ccPay = list
        .filter((t) => t.type === 'expense' && t.category === 'Credit Card Payment')
        .reduce((s, t) => s + (Number(t.amount) || 0), 0);
      return { inc, cashExp, ccPay, net: inc - cashExp - ccPay };
    };

    const filtered = transactions.filter((t) => t.date && t.date.startsWith(monthKey));
    const selectedStats = calcCashNet(filtered);

    const totalExp = filtered
      .filter((t) => t.type === 'expense' && t.category !== 'Credit Card Payment' && !isTransferTx(t))
      .reduce((s, t) => s + (Number(t.amount) || 0), 0);

    const baseCarry = typeof settings.carryOverBalance === 'number' ? settings.carryOverBalance : 0;

    let carryForward = 0;
    if (isCurrentMonth) {
      carryForward = baseCarry;
    } else if (monthKey > currentMonthKey) {
      const interveningTxs = transactions.filter((t) => {
        if (!t.date) return false;
        const ym = t.date.slice(0, 7);
        return ym >= currentMonthKey && ym < monthKey;
      });
      carryForward = baseCarry + calcCashNet(interveningTxs).net;
    }

    const bal = carryForward + selectedStats.net;

    const catMap: Record<string, number> = {};
    filtered
      .filter((t) => t.type === 'expense' && t.category !== 'Credit Card Payment' && !isTransferTx(t))
      .forEach((t) => {
        const c = t.category || 'Other';
        catMap[c] = (catMap[c] || 0) + (Number(t.amount) || 0);
      });

    const sortedCats = Object.entries(catMap).sort((a, b) => b[1] - a[1]);

    return {
      monthTxs: filtered,
      totalIncome: selectedStats.inc,
      cashOutflow: selectedStats.cashExp + selectedStats.ccPay,
      totalExpense: totalExp,
      overallBalance: bal,
      categoryBreakdown: sortedCats
    };
  }, [transactions, monthKey, currentMonthKey, isCurrentMonth, settings.carryOverBalance, isCreditTx]);

  // Build ordered slides: Bank / Debit accounts first, then Credit Cards
  const slides = useMemo<DeckSlide[]>(() => {
    const items: DeckSlide[] = [];

    if (debitCards.length === 0) {
      items.push({
        id: 'virtual-main-account',
        isVirtualMain: true,
        kind: 'debit',
        name: 'Main Account',
        subtitle: 'Cash & Bank',
        color: 'gold',
        primaryValue: overallBalance,
        leftLabel: 'Income this month',
        leftValue: totalIncome,
        rightLabel: 'Spent this month',
        rightValue: cashOutflow
      });
    } else {
      debitCards.forEach((card, idx) => {
        const stats = getDebitCardMonthStats(card.id, monthKey);
        const last4Part = card.last4 ? ` · •••• ${card.last4}` : '';
        items.push({
          id: card.id,
          card,
          kind: 'debit',
          name: card.name || 'Account',
          subtitle: `${card.subType || 'Bank'}${last4Part}`,
          color: getCardColor(card, idx),
          primaryValue: stats.balance,
          leftLabel: 'Income this month',
          leftValue: stats.income,
          rightLabel: 'Spent this month',
          rightValue: stats.spent
        });
      });
    }

    creditCards.forEach((card, idx) => {
      const outstanding = getCardOutstanding(card.id);
      const limit = getCardLimit(card);
      const available = Math.max(0, limit - outstanding);
      const dueDay = getCardDueDay(card);
      const monthSpent = getCreditCardMonthSpent(card.id, monthKey);
      const last4 = card.last4 && /^\d{1,4}$/.test(String(card.last4)) ? String(card.last4).padStart(4, '0') : '0000';
      items.push({
        id: card.id,
        card,
        kind: 'credit',
        name: card.name || 'Credit Card',
        subtitle: `Credit Card · •••• ${last4} · Due ${dueDay}`,
        color: getCardColor(card, debitCards.length + idx),
        primaryValue: outstanding,
        primaryTag: 'Outstanding',
        leftLabel: 'Spent this month',
        leftValue: monthSpent,
        rightLabel: 'Available limit',
        rightValue: available
      });
    });

    return items;
  }, [
    debitCards,
    creditCards,
    overallBalance,
    totalIncome,
    cashOutflow,
    monthKey,
    getDebitCardMonthStats,
    getCardColor,
    getCardOutstanding,
    getCardLimit,
    getCardDueDay,
    getCreditCardMonthSpent
  ]);

  const activeIndex = useMemo(() => {
    if (!activeHomeCardId) return 0;
    const idx = slides.findIndex((s) => s.id === activeHomeCardId);
    return idx >= 0 ? idx : 0;
  }, [slides, activeHomeCardId]);

  useEffect(() => {
    const current = slides[activeIndex];
    if (current && !current.isVirtualMain && activeHomeCardId !== current.id) {
      setActiveHomeCardId(current.id);
    } else if (current?.isVirtualMain && activeHomeCardId !== null) {
      setActiveHomeCardId(null);
    }
  }, [slides, activeIndex, activeHomeCardId, setActiveHomeCardId]);

  const activeSlide = slides[activeIndex] || slides[0];
  const availableFunds = debitCards.length > 0 ? totalDebitBalance : overallBalance;

  const goToSlide = (idx: number) => {
    if (slides.length === 0) return;
    const normalized = ((idx % slides.length) + slides.length) % slides.length;
    const target = slides[normalized];
    haptic();
    setActiveHomeCardId(target.isVirtualMain ? null : target.id);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    if (slides.length <= 1) return;
    const t = e.touches[0];
    touchStartRef.current = { x: t.clientX, y: t.clientY, lockedAxis: null };
    setIsDragging(true);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!touchStartRef.current || slides.length <= 1) return;
    const t = e.touches[0];
    const dx = t.clientX - touchStartRef.current.x;
    const dy = t.clientY - touchStartRef.current.y;

    if (!touchStartRef.current.lockedAxis) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      touchStartRef.current.lockedAxis = Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y';
    }

    if (touchStartRef.current.lockedAxis === 'x') {
      setDragX(Math.max(-140, Math.min(140, dx)));
    }
  };

  const handleTouchEnd = () => {
    if (!touchStartRef.current) return;
    const finalDx = dragX;
    touchStartRef.current = null;
    setIsDragging(false);
    setDragX(0);

    if (slides.length > 1 && Math.abs(finalDx) > 42) {
      if (finalDx < 0) {
        goToSlide(activeIndex + 1);
      } else {
        goToSlide(activeIndex - 1);
      }
    }
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === 'touch' || slides.length <= 1) return;
    if ((e.target as HTMLElement).closest('button')) return;
    touchStartRef.current = { x: e.clientX, y: e.clientY, lockedAxis: 'x' };
    setIsDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (e.pointerType === 'touch' || !touchStartRef.current || slides.length <= 1) return;
    const dx = e.clientX - touchStartRef.current.x;
    setDragX(Math.max(-140, Math.min(140, dx)));
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    if (e.pointerType === 'touch' || !touchStartRef.current) return;
    handleTouchEnd();
  };

  // Filter Recent Transactions for the active swiped card (or All)
  const displayedRecentTxs = useMemo(() => {
    if (recentScope === 'all' || !activeSlide || activeSlide.isVirtualMain) {
      return monthTxs.slice(0, 4);
    }
    if (activeSlide.kind === 'debit') {
      const srcTag = `[src:${activeSlide.id}]`;
      return monthTxs
        .filter((t) => {
          if (t.cardId === activeSlide.id || t.cardId === activeSlide.name) return true;
          if (isTransferTx(t) && getTransferToCardId(t.notes) === activeSlide.id) return true;
          if (t.category === 'Credit Card Payment' && t.notes?.includes(srcTag)) return true;
          return false;
        })
        .slice(0, 4);
    }
    const isDefaultCC = Boolean(creditCards[0] && creditCards[0].id === activeSlide.id);
    return monthTxs
      .filter((t) => {
        if (t.cardId === activeSlide.id || t.cardId === activeSlide.name) return true;
        if (!t.cardId && isDefaultCC && (isCreditTx(t) || t.category === 'Credit Card Payment')) return true;
        return false;
      })
      .slice(0, 4);
  }, [recentScope, activeSlide, monthTxs, creditCards, isCreditTx]);

  const handleShiftMonth = (delta: number) => {
    haptic();
    const next = shiftMonth(selectedYear, selectedMonth, delta);
    setSelectedYear(next.year);
    setSelectedMonth(next.month);
  };

  const handleToggleCat = () => {
    haptic();
    setCatOpen((prev) => {
      const next = !prev;
      localStorage.setItem('swCategoryOpen', next ? 'true' : 'false');
      return next;
    });
  };

  const symPrefix = currency === 'RM' || currency === 'Rp' ? `${currency} ` : currency;

  return (
    <section id="page-dashboard" className="page active">
      {/* Month Selector */}
      <div className="sw-month-bar" id="dash-month-bar">
        <button className="sw-month-arrow" type="button" onClick={() => handleShiftMonth(-1)} aria-label="Previous month">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="15 18 9 12 15 6" />
          </svg>
        </button>
        <span className="sw-month-label">{formatMonthYear(selectedYear, selectedMonth)}</span>
        <button className="sw-month-arrow" type="button" onClick={() => handleShiftMonth(1)} aria-label="Next month">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="9 18 15 12 9 6" />
          </svg>
        </button>
      </div>

      {/* Available Funds Header Row */}
      <div className="hc-funds-bar">
        <button
          type="button"
          className="hc-funds-trigger"
          onClick={() => {
            haptic();
            setManageSheetOpen(true);
          }}
          aria-label="View all accounts and cards"
        >
          <span className="hc-funds-label">Available funds</span>
          <strong className="hc-funds-amount">{mask(formatCurrency(availableFunds, currency))}</strong>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <polyline points="6 9 12 15 18 9" />
          </svg>
        </button>

        <button
          type="button"
          className="hc-manage-btn"
          onClick={() => {
            haptic();
            setManageSheetOpen(true);
          }}
          aria-label="Manage cards and bank accounts"
          title="Manage cards and accounts"
        >
          <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <line x1="8" y1="6" x2="21" y2="6" />
            <line x1="8" y1="12" x2="21" y2="12" />
            <line x1="8" y1="18" x2="21" y2="18" />
            <line x1="3" y1="6" x2="3.01" y2="6" />
            <line x1="3" y1="12" x2="3.01" y2="12" />
            <line x1="3" y1="18" x2="3.01" y2="18" />
          </svg>
        </button>
      </div>

      {/* Swipeable Stacked Card Deck */}
      <div
        className={`hc-deck-wrap${slides.length > 1 ? ' has-stack' : ''}`}
        role="region"
        aria-roledescription="carousel"
        aria-label="Your cards and bank accounts"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') {
            e.preventDefault();
            goToSlide(activeIndex + 1);
          } else if (e.key === 'ArrowLeft') {
            e.preventDefault();
            goToSlide(activeIndex - 1);
          }
        }}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      >
        {/* Background peeking cards (+2 and +1) */}
        {slides.length >= 3 && (() => {
          const peek2 = slides[(activeIndex + 2) % slides.length];
          return (
            <div
              key={`peek2-${peek2.id}`}
              className={`hc-card hc-peek-2 hc-theme-${peek2.color}`}
              aria-hidden="true"
              onClick={() => goToSlide(activeIndex + 2)}
            />
          );
        })()}

        {slides.length >= 2 && (() => {
          const peek1 = slides[(activeIndex + 1) % slides.length];
          return (
            <div
              key={`peek1-${peek1.id}`}
              className={`hc-card hc-peek-1 hc-theme-${peek1.color}`}
              aria-hidden="true"
              onClick={() => goToSlide(activeIndex + 1)}
            />
          );
        })()}

        {/* Front Active Card */}
        {activeSlide && (
          <article
            key={activeSlide.id}
            className={`hc-card hc-active hc-theme-${activeSlide.color}${isDragging ? ' is-dragging' : ''}`}
            style={dragX !== 0 ? { transform: `translateX(${dragX}px)` } : undefined}
          >
            <div className="hc-card-top">
              <div className="hc-brand">
                <div className={`hc-badge hc-badge-${activeSlide.color}`} aria-hidden="true">
                  {activeSlide.kind === 'debit' ? (
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M3 21h18" />
                      <path d="M3 10h18" />
                      <path d="M5 6l7-3 7 3" />
                      <path d="M4 10v11" />
                      <path d="M20 10v11" />
                      <path d="M8 14v3" />
                      <path d="M12 14v3" />
                      <path d="M16 14v3" />
                    </svg>
                  ) : (
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                      <rect x="2" y="5" width="20" height="14" rx="2.5" />
                      <line x1="2" y1="10" x2="22" y2="10" />
                    </svg>
                  )}
                </div>
                <div className="hc-brand-text">
                  <span className="hc-card-name">{activeSlide.name}</span>
                  <span className="hc-card-sub">{activeSlide.subtitle}</span>
                </div>
              </div>

              <div className="hc-top-actions">
                {activeSlide.kind === 'credit' && activeSlide.primaryValue > 0 && (
                  <button
                    type="button"
                    className="hc-pay-chip"
                    onClick={(e) => {
                      e.stopPropagation();
                      haptic();
                      onOpenPayCardModal(activeSlide.id);
                    }}
                  >
                    Pay
                  </button>
                )}
                <button
                  type="button"
                  className="hc-edit-btn"
                  aria-label={activeSlide.isVirtualMain ? 'Set up bank account' : `Edit ${activeSlide.name}`}
                  title={activeSlide.isVirtualMain ? 'Set up bank account' : `Edit ${activeSlide.name}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    haptic();
                    if (activeSlide.isVirtualMain) {
                      onOpenCardModal(null, 'debit');
                    } else {
                      onOpenCardModal(activeSlide.card || null, activeSlide.kind);
                    }
                  }}
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                    <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                  </svg>
                </button>
              </div>
            </div>

            <div className="hc-balance-block">
              {activeSlide.primaryTag && (
                <span className="hc-balance-tag">{activeSlide.primaryTag}</span>
              )}
              <div className="hc-balance-row">
                {hidden ? (
                  <span className="hc-balance-masked">••••••</span>
                ) : (
                  <span className="hc-balance-value">
                    <span className="hc-balance-currency">
                      {activeSlide.primaryValue < 0 ? `-${symPrefix.trim()} ` : symPrefix}
                    </span>
                    <span className="hc-balance-digits">{formatNumberOnly(activeSlide.primaryValue)}</span>
                  </span>
                )}
                <button
                  type="button"
                  className="hc-eye-btn"
                  aria-label={hidden ? 'Show balances' : 'Hide balances'}
                  onClick={(e) => {
                    e.stopPropagation();
                    haptic();
                    void toggleBalanceHidden();
                  }}
                >
                  {hidden ? (
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
                      <line x1="1" y1="1" x2="23" y2="23" />
                    </svg>
                  ) : (
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                      <circle cx="12" cy="12" r="3" />
                    </svg>
                  )}
                </button>
              </div>
            </div>

            <div className="hc-bottom-split">
              <div className="hc-split-col">
                <span className="hc-split-label">{activeSlide.leftLabel}</span>
                <strong className="hc-split-val">{mask(formatCurrency(activeSlide.leftValue, currency))}</strong>
              </div>
              <span className="hc-split-divider" aria-hidden="true" />
              <div className="hc-split-col">
                <span className="hc-split-label">{activeSlide.rightLabel}</span>
                <strong className="hc-split-val">{mask(formatCurrency(activeSlide.rightValue, currency))}</strong>
              </div>
            </div>
          </article>
        )}
      </div>

      {/* Pagination Dots + Add Card (+) Button */}
      <div className="hc-dots-bar" role="tablist" aria-label="Select card">
        {slides.map((s, idx) => {
          const isAct = idx === activeIndex;
          return (
            <button
              key={s.id}
              type="button"
              role="tab"
              aria-selected={isAct}
              aria-label={`Show ${s.name}`}
              className={`hc-dot-hit${isAct ? ' active' : ''}`}
              onClick={() => goToSlide(idx)}
            >
              <span className="hc-dot-pill" />
            </button>
          );
        })}
        <button
          type="button"
          className="hc-add-card-dot"
          aria-label="Add card or bank account"
          title="Add card or bank account"
          onClick={() => {
            haptic();
            onOpenCardModal(null, 'debit');
          }}
        >
          <span className="hc-add-card-circle" aria-hidden="true">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
          </span>
        </button>
      </div>

      {/* 3-Column Mini Stats */}
      <div className="sw-mini-stats">
        <button type="button" className="sw-mini-card" onClick={() => { haptic(); onNavigate('wallet', 'cards'); }}>
          <span className="sw-mini-label">Credit Card</span>
          <span className="sw-mini-val debt">{mask(formatCurrency(totalCardDebt, currency))}</span>
        </button>
        <button type="button" className="sw-mini-card" onClick={() => { haptic(); onNavigate('wallet', 'savings'); }}>
          <span className="sw-mini-label">Savings</span>
          <span className="sw-mini-val savings">{mask(formatCurrency(totalSavings, currency))}</span>
        </button>
        <button type="button" className="sw-mini-card" onClick={() => { haptic(); onNavigate('wallet', 'loans'); }}>
          <span className="sw-mini-label">Loans</span>
          <span className="sw-mini-val loans">{mask(formatCurrency(totalLoansRemaining, currency))}</span>
        </button>
      </div>

      {/* Spending by Category Dropdown */}
      {categoryBreakdown.length > 0 && (
        <div className="sw-section">
          <div className={`sw-cat-dropdown-card${catOpen ? ' open' : ''}`}>
            <button
              type="button"
              className="sw-cat-dropdown-header"
              aria-expanded={catOpen}
              onClick={handleToggleCat}
            >
              <div className="sw-cat-dropdown-left">
                <span className="sw-cat-dropdown-title">Spending by Category</span>
                <span className="sw-cat-dropdown-sub">
                  {categoryBreakdown.length} {categoryBreakdown.length === 1 ? 'category' : 'categories'}
                </span>
              </div>
              <div className="sw-cat-dropdown-right">
                <span className="sw-cat-dropdown-total">{mask(formatCurrency(totalExpense, currency))}</span>
                <svg className="sw-cat-dropdown-chevron" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="6 9 12 15 18 9" />
                </svg>
              </div>
            </button>
            <div className="sw-cat-dropdown-body">
              <div className="sw-cat-dropdown-inner">
                <div className="sw-cat-breakdown-list">
                  {categoryBreakdown.map(([cat, spent]) => {
                    const pct = totalExpense > 0 ? Math.round((spent / totalExpense) * 100) : 0;
                    const meta = getCategoryMeta(cat, 'expense');
                    return (
                      <div
                        key={cat}
                        className="sw-cat-row"
                        role="button"
                        tabIndex={0}
                        onClick={() => {
                          haptic();
                          onNavigate('categories');
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            onNavigate('categories');
                          }
                        }}
                      >
                        <div className="sw-cat-row-top">
                          <span className="sw-cat-name">{cat}</span>
                          <span className="sw-cat-val">
                            {formatCurrency(spent, currency)} ({pct}%)
                          </span>
                        </div>
                        <div className="sw-cat-bar-track" style={{ background: meta.bg }}>
                          <div className="sw-cat-bar-fill" style={{ width: `${pct}%`, background: meta.color }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Recent Transactions (Contextual to Active Swiped Card or All) */}
      <div className="sw-section">
        <div className="sw-section-row">
          <h2 className="sw-section-heading">
            {activeSlide && !activeSlide.isVirtualMain && recentScope === 'card'
              ? `Recent · ${activeSlide.name}`
              : 'Recent Transactions'}
          </h2>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
            {debitCards.length >= 1 && (
              <button
                type="button"
                className="hc-move-btn"
                onClick={() => {
                  haptic();
                  onOpenTransfer(activeSlide?.kind === 'debit' && !activeSlide.isVirtualMain ? activeSlide.id : null);
                }}
              >
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M17 4l4 4-4 4" />
                  <path d="M3 8h18" />
                  <path d="M7 20l-4-4 4-4" />
                  <path d="M21 16H3" />
                </svg>
                <span>Move</span>
              </button>
            )}
            {activeSlide && !activeSlide.isVirtualMain && (
              <button
                type="button"
                className="hc-scope-btn"
                onClick={() => {
                  haptic();
                  setRecentScope((prev) => (prev === 'card' ? 'all' : 'card'));
                }}
              >
                {recentScope === 'card' ? 'Show all' : activeSlide.name}
              </button>
            )}
            <button
              type="button"
              className="sw-see-all-btn"
              onClick={() => {
                haptic();
                onNavigate('transactions');
              }}
            >
              See all
            </button>
          </div>
        </div>
        <div className="sw-recent-list">
          {displayedRecentTxs.length === 0 ? (
            <div className="sw-empty-card">
              <div className="sw-empty-title">
                {activeSlide && !activeSlide.isVirtualMain && recentScope === 'card'
                  ? `No transactions on ${activeSlide.name}`
                  : 'No transactions yet'}
              </div>
              <div className="sw-empty-sub">
                {activeSlide && !activeSlide.isVirtualMain && recentScope === 'card'
                  ? `Tap the + button below to record income or spending for ${activeSlide.name}.`
                  : 'Tap the + button below to add your salary, food, bills, or rent.'}
              </div>
            </div>
          ) : (
            displayedRecentTxs.map((tx) => (
              <TransactionRow
                key={tx.id}
                tx={tx}
                currency={currency}
                cardName={tx.cardId ? getCardNameById(tx.cardId) : undefined}
                onInspect={onInspectTx}
                onDelete={onDeleteTx}
              />
            ))
          )}
        </div>
      </div>

      {/* All Accounts & Cards Quick Switcher Sheet */}
      <ModalSheet
        open={manageSheetOpen}
        title="Accounts & Cards"
        onClose={() => setManageSheetOpen(false)}
        small
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
          {slides.map((s, idx) => {
            const isSelected = idx === activeIndex;
            return (
              <div
                key={s.id}
                role="button"
                tabIndex={0}
                className={`hc-sheet-item${isSelected ? ' active' : ''}`}
                onClick={() => {
                  goToSlide(idx);
                  setManageSheetOpen(false);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    goToSlide(idx);
                    setManageSheetOpen(false);
                  }
                }}
              >
                <div className={`hc-badge hc-badge-${s.color}`} style={{ width: 36, height: 36 }} aria-hidden="true">
                  {s.kind === 'debit' ? (
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M3 21h18M3 10h18M5 6l7-3 7 3M4 10v11M20 10v11M8 14v3M12 14v3M16 14v3" />
                    </svg>
                  ) : (
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                      <rect x="2" y="5" width="20" height="14" rx="2.5" />
                      <line x1="2" y1="10" x2="22" y2="10" />
                    </svg>
                  )}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontFamily: 'Outfit, sans-serif', fontWeight: 700, fontSize: '0.95rem', color: 'var(--ink-primary)' }}>
                    {s.name}
                  </div>
                  <div style={{ fontSize: '0.76rem', color: 'var(--ink-secondary)' }}>{s.subtitle}</div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div
                    style={{
                      fontFamily: 'Outfit, sans-serif',
                      fontWeight: 700,
                      fontSize: '0.94rem',
                      color: s.kind === 'credit' ? 'var(--expense)' : 'var(--ink-primary)',
                      fontVariantNumeric: 'tabular-nums'
                    }}
                  >
                    {mask(formatCurrency(s.primaryValue, currency))}
                  </div>
                  {s.kind === 'credit' && (
                    <div style={{ fontSize: '0.68rem', color: 'var(--ink-secondary)' }}>Outstanding</div>
                  )}
                </div>
              </div>
            );
          })}

          <div style={{ display: 'flex', gap: '0.55rem', marginTop: '0.4rem' }}>
            <button
              type="button"
              className="btn-primary"
              style={{ flex: 1, marginTop: 0 }}
              onClick={() => {
                setManageSheetOpen(false);
                onOpenCardModal(null, 'debit');
              }}
            >
              + Bank / Debit
            </button>
            <button
              type="button"
              className="btn-secondary"
              style={{ flex: 1 }}
              onClick={() => {
                setManageSheetOpen(false);
                onOpenCardModal(null, 'credit');
              }}
            >
              + Credit Card
            </button>
          </div>
        </div>
      </ModalSheet>
    </section>
  );
}
