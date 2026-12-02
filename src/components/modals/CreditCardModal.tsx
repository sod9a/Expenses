import React, { useEffect, useRef, useState } from 'react';
import { ModalSheet } from '@/components/modals/ModalSheet';
import { useFinance } from '@/context/FinanceContext';
import type { CardColor, CardKind, CreditCard, DebitSubType } from '@/types/finance';
import { WALLET_CARD_COLORS, inferBankCardColor } from '@/utils/categories';
import { formatCentInput, formatCurrency, haptic } from '@/utils/format';

interface CreditCardModalProps {
  open: boolean;
  editingCard: CreditCard | null;
  initialKind?: CardKind;
  onClose: () => void;
}

const DEBIT_SUBTYPES: readonly { id: DebitSubType; icon: React.ReactNode }[] = [
  {
    id: 'Bank',
    icon: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M3 21h18" />
        <path d="M3 10h18" />
        <path d="M5 6l7-3 7 3" />
        <path d="M4 10v11" />
        <path d="M20 10v11" />
        <path d="M8 14v3" />
        <path d="M12 14v3" />
        <path d="M16 14v3" />
      </svg>
    )
  },
  {
    id: 'Debit Card',
    icon: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="2" y="5" width="20" height="14" rx="2.5" />
        <line x1="2" y1="10" x2="22" y2="10" />
      </svg>
    )
  },
  {
    id: 'E-Wallet',
    icon: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="6" y="2" width="12" height="20" rx="2.5" />
        <line x1="11" y1="18" x2="13" y2="18" />
      </svg>
    )
  },
  {
    id: 'Cash',
    icon: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="2" y="6" width="20" height="12" rx="2" />
        <circle cx="12" cy="12" r="2.8" />
        <path d="M6 12h.01M18 12h.01" />
      </svg>
    )
  }
];

function parseAmountInput(raw: string): number {
  const cleaned = raw.replace(/[^0-9.-]/g, '');
  return parseFloat(cleaned);
}

export function CreditCardModal({
  open,
  editingCard,
  initialKind = 'debit',
  onClose
}: CreditCardModalProps) {
  const {
    settings,
    allCards,
    debitCards,
    mainAccountSummary,
    getCardLimit,
    getCardDueDay,
    getCardColor,
    getDebitCardBalance,
    saveWalletCard,
    deleteCreditCard
  } = useFinance();

  const [kind, setKind] = useState<CardKind>(initialKind);
  const [subType, setSubType] = useState<DebitSubType>('Bank');
  const [name, setName] = useState('');
  const [last4, setLast4] = useState('');
  const [balance, setBalance] = useState('');
  const [carryOverHistory, setCarryOverHistory] = useState(false);
  const [limit, setLimit] = useState('');
  const [dueDay, setDueDay] = useState('25');
  const [color, setColor] = useState<CardColor>('gold');
  const [colorTouched, setColorTouched] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      setError('');
      setColorTouched(Boolean(editingCard));
      if (editingCard) {
        const idx = allCards.findIndex((c) => c.id === editingCard.id);
        const cardKind: CardKind = editingCard.cardType === 'debit' ? 'debit' : 'credit';
        setKind(cardKind);
        setName(editingCard.name || '');
        setLast4(editingCard.last4 && editingCard.last4 !== '0000' ? editingCard.last4 : '');
        setColor(getCardColor(editingCard, idx >= 0 ? idx : 0));
        if (cardKind === 'debit') {
          const st = (editingCard.subType as DebitSubType) || 'Bank';
          setSubType(DEBIT_SUBTYPES.some((item) => item.id === st) ? st : 'Bank');
          setBalance(getDebitCardBalance(editingCard.id).toFixed(2));
          setCarryOverHistory(false);
          setLimit('');
          setDueDay('25');
        } else {
          setSubType('Bank');
          setBalance('');
          setCarryOverHistory(false);
          setLimit(String(getCardLimit(editingCard).toFixed(2)));
          setDueDay(String(getCardDueDay(editingCard)));
        }
      } else {
        const shouldOfferCarryOver =
          initialKind === 'debit' &&
          debitCards.length === 0 &&
          (mainAccountSummary.unlinkedCount > 0 || mainAccountSummary.balance > 0);
        setKind(initialKind);
        setSubType('Bank');
        setName('');
        setLast4('');
        setCarryOverHistory(shouldOfferCarryOver);
        setBalance(shouldOfferCarryOver && mainAccountSummary.balance > 0 ? mainAccountSummary.balance.toFixed(2) : '');
        setLimit('');
        setDueDay(String(settings.creditPoolDueDay || 25));
        setColor(initialKind === 'debit' ? 'gold' : 'blue');
      }
    }
    wasOpenRef.current = open;
  }, [
    open,
    editingCard,
    initialKind,
    allCards,
    debitCards.length,
    mainAccountSummary.balance,
    mainAccountSummary.unlinkedCount,
    getCardLimit,
    getCardDueDay,
    getCardColor,
    getDebitCardBalance,
    settings.creditPoolDueDay
  ]);

  const handleNameChange = (val: string) => {
    setName(val);
    if (!colorTouched && !editingCard) {
      const inferred = inferBankCardColor(val, kind);
      if (inferred) setColor(inferred);
    }
  };

  const handleSwitchKind = (next: CardKind) => {
    haptic();
    setKind(next);
    setError('');
    if (!colorTouched && !editingCard) {
      const inferred = inferBankCardColor(name, next);
      setColor(inferred || (next === 'debit' ? 'gold' : 'blue'));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const trimmed = name.trim();
    const digits = last4.replace(/\D/g, '').slice(-4);

    if (!trimmed) {
      return setError(kind === 'debit' ? 'Please enter a bank or card name.' : 'Please enter a credit card name.');
    }

    if (kind === 'debit') {
      const numBal = balance.trim() === '' ? 0 : parseAmountInput(balance);
      if (Number.isNaN(numBal)) {
        return setError('Please enter a valid balance amount.');
      }
      setSaving(true);
      try {
        await saveWalletCard(
          {
            cardType: 'debit',
            subType,
            name: trimmed,
            last4: digits ? digits.padStart(4, '0') : '',
            currentBalance: numBal,
            color,
            carryOverMainHistory: !editingCard && carryOverHistory
          },
          editingCard?.id
        );
        onClose();
      } catch {
        setError('Failed to save account. Please try again.');
      } finally {
        setSaving(false);
      }
      return;
    }

    const numLimit = parseAmountInput(limit);
    const numDue = parseInt(dueDay, 10);
    if (Number.isNaN(numLimit) || numLimit < 0) {
      return setError('Please enter a valid credit limit.');
    }
    if (Number.isNaN(numDue) || numDue < 1 || numDue > 31) {
      return setError('Please enter a valid due day (1 to 31).');
    }

    setSaving(true);
    try {
      await saveWalletCard(
        {
          cardType: 'credit',
          subType: 'Credit Card',
          name: trimmed,
          last4: digits ? digits.padStart(4, '0') : '0000',
          limit: numLimit,
          dueDay: numDue,
          color
        },
        editingCard?.id
      );
      onClose();
    } catch {
      setError('Failed to save credit card. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!editingCard) return;
    const label = editingCard.cardType === 'debit' ? 'account' : 'card';
    if (!window.confirm(`Delete "${editingCard.name}"? Past transactions linked to this ${label} will remain in your history.`)) {
      return;
    }
    await deleteCreditCard(editingCard.id);
    onClose();
  };

  const modalTitle = editingCard
    ? editingCard.cardType === 'debit'
      ? 'Edit Account / Card'
      : 'Edit Credit Card'
    : 'Add Card or Bank Account';

  return (
    <ModalSheet open={open} title={modalTitle} onClose={onClose} small>
      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
        {!editingCard && (
          <div className="type-toggle" role="radiogroup" aria-label="Card or account category">
            <button
              type="button"
              role="radio"
              aria-checked={kind === 'debit'}
              className={`type-btn income${kind === 'debit' ? ' active' : ''}`}
              onClick={() => handleSwitchKind('debit')}
            >
              Bank / Debit
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={kind === 'credit'}
              className={`type-btn expense${kind === 'credit' ? ' active' : ''}`}
              onClick={() => handleSwitchKind('credit')}
            >
              Credit Card
            </button>
          </div>
        )}

        {error && (
          <div className="auth-error" style={{ display: 'block', marginTop: 0 }}>
            {error}
          </div>
        )}

        <div className="input-group" style={{ marginBottom: 0 }}>
          <label htmlFor="cc-name">{kind === 'debit' ? 'Bank / Account Name' : 'Credit Card Name'}</label>
          <input
            id="cc-name"
            type="text"
            placeholder={kind === 'debit' ? 'e.g. Maybank, CIMB, Touch n Go' : 'e.g. RHB Shell Visa, Maybank 2 Cards'}
            value={name}
            onChange={(e) => handleNameChange(e.target.value)}
          />
        </div>

        {kind === 'debit' && (
          <>
            <div className="input-group" style={{ marginBottom: 0 }}>
              <label id="debit-subtype-label">Account Type</label>
              <div className="acct-type-grid" role="radiogroup" aria-labelledby="debit-subtype-label">
                {DEBIT_SUBTYPES.map((st) => {
                  const active = subType === st.id;
                  return (
                    <button
                      key={st.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      className={`acct-type-btn${active ? ' active' : ''}`}
                      onClick={() => {
                        haptic();
                        setSubType(st.id);
                      }}
                    >
                      <span className="acct-type-icon">{st.icon}</span>
                      <span>{st.id}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="input-group" style={{ marginBottom: 0 }}>
              <label htmlFor="cc-bal">Current Balance</label>
              <div className="amount-input-wrap">
                <span className="currency-symbol">{settings.currency}</span>
                <input
                  id="cc-bal"
                  type="text"
                  inputMode="numeric"
                  placeholder="0.00"
                  value={balance}
                  onChange={(e) => setBalance(formatCentInput(e.target.value))}
                />
              </div>
            </div>

            {!editingCard && mainAccountSummary.unlinkedCount > 0 && (
              <label className={`carryover-toggle-card${carryOverHistory ? ' active' : ''}`}>
                <input
                  type="checkbox"
                  checked={carryOverHistory}
                  onChange={(e) => {
                    haptic();
                    const checked = e.target.checked;
                    setCarryOverHistory(checked);
                    if (checked && !balance && mainAccountSummary.balance > 0) {
                      setBalance(mainAccountSummary.balance.toFixed(2));
                    }
                  }}
                />
                <span className="carryover-toggle-copy">
                  <span className="carryover-toggle-title">Keep Main Account history &amp; monthly totals</span>
                  <span className="carryover-toggle-sub">
                    Moves {formatCurrency(mainAccountSummary.monthIncome, settings.currency)} income and{' '}
                    {formatCurrency(mainAccountSummary.monthSpent, settings.currency)} spent this month ({mainAccountSummary.unlinkedCount}{' '}
                    {mainAccountSummary.unlinkedCount === 1 ? 'transaction' : 'transactions'}) to this account.
                  </span>
                </span>
              </label>
            )}

            <div className="input-group" style={{ marginBottom: 0 }}>
              <label htmlFor="cc-last4-debit">Last 4 Digits (optional)</label>
              <input
                id="cc-last4-debit"
                type="text"
                inputMode="numeric"
                maxLength={4}
                placeholder="Optional, e.g. 4821"
                value={last4}
                onChange={(e) => setLast4(e.target.value)}
              />
            </div>
          </>
        )}

        {kind === 'credit' && (
          <>
            <div className="input-group" style={{ marginBottom: 0 }}>
              <label htmlFor="cc-last4">Last 4 Digits</label>
              <input
                id="cc-last4"
                type="text"
                inputMode="numeric"
                maxLength={4}
                placeholder="1234"
                value={last4}
                onChange={(e) => setLast4(e.target.value)}
              />
            </div>

            <div className="input-group" style={{ marginBottom: 0 }}>
              <label htmlFor="cc-limit">Credit Limit</label>
              <div className="amount-input-wrap">
                <span className="currency-symbol">{settings.currency}</span>
                <input
                  id="cc-limit"
                  type="text"
                  inputMode="numeric"
                  placeholder="0.00"
                  value={limit}
                  onChange={(e) => setLimit(formatCentInput(e.target.value))}
                />
              </div>
            </div>

            <div className="input-group" style={{ marginBottom: 0 }}>
              <label htmlFor="cc-due">Billing Due Day (1 to 31)</label>
              <input
                id="cc-due"
                type="number"
                min={1}
                max={31}
                value={dueDay}
                onChange={(e) => setDueDay(e.target.value)}
              />
            </div>
          </>
        )}

        <div className="input-group" style={{ marginBottom: 0 }}>
          <div className="cc-theme-header">
            <label id="cc-theme-label" style={{ marginBottom: 0 }}>
              Card Theme
            </label>
            <span className="cc-theme-selected-name">
              {WALLET_CARD_COLORS.find((c) => c.key === color)?.label || 'Black & Yellow'}
            </span>
          </div>
          <div className="cc-theme-grid" role="radiogroup" aria-labelledby="cc-theme-label">
            {WALLET_CARD_COLORS.map((c) => {
              const isSelected = color === c.key;
              return (
                <button
                  key={c.key}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  aria-label={c.label}
                  title={c.label}
                  className={`cc-theme-swatch${isSelected ? ' active' : ''}${c.lightInk ? ' light-ink' : ''}`}
                  onClick={() => {
                    haptic();
                    setColorTouched(true);
                    setColor(c.key);
                  }}
                >
                  <span className="cc-theme-dot" style={{ background: c.swatch }} aria-hidden="true">
                    {isSelected && (
                      <svg
                        className="cc-theme-check-icon"
                        width="14"
                        height="14"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="3"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div style={{ display: 'flex', gap: '0.55rem', marginTop: '0.25rem' }}>
          <button type="submit" className="btn-primary" style={{ flex: 2, marginTop: 0 }} disabled={saving}>
            {saving ? 'Saving…' : editingCard ? 'Save Changes' : kind === 'debit' ? 'Add Account' : 'Add Credit Card'}
          </button>
          {editingCard && (
            <button type="button" className="btn-danger" style={{ flex: 1 }} onClick={() => void handleDelete()}>
              Delete
            </button>
          )}
        </div>
      </form>
    </ModalSheet>
  );
}
