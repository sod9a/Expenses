import React, { useEffect, useRef, useState } from 'react';
import { ModalSheet } from '@/components/modals/ModalSheet';
import { useFinance } from '@/context/FinanceContext';
import { formatCentInput, formatCurrency, haptic, todayISO } from '@/utils/format';

interface TransferModalProps {
  open: boolean;
  initialFromCardId?: string | null;
  onClose: () => void;
  onAddAccount: () => void;
}

export function TransferModal({
  open,
  initialFromCardId,
  onClose,
  onAddAccount
}: TransferModalProps) {
  const { settings, debitCards, activeHomeCardId, getDebitCardBalance, recordAccountTransfer } = useFinance();

  const [fromCardId, setFromCardId] = useState('');
  const [toCardId, setToCardId] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(todayISO());
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      setError('');
      setAmount('');
      setDate(todayISO());
      setNotes('');

      const preferredFrom =
        (initialFromCardId && debitCards.some((d) => d.id === initialFromCardId) ? initialFromCardId : null) ||
        (activeHomeCardId && debitCards.some((d) => d.id === activeHomeCardId) ? activeHomeCardId : null) ||
        debitCards[0]?.id ||
        '';
      const preferredTo = debitCards.find((d) => d.id !== preferredFrom)?.id || '';

      setFromCardId(preferredFrom);
      setToCardId(preferredTo);
    }
    wasOpenRef.current = open;
  }, [open, initialFromCardId, activeHomeCardId, debitCards]);

  const handleSelectFrom = (id: string) => {
    haptic();
    setFromCardId(id);
    if (toCardId === id) {
      const nextTo = debitCards.find((d) => d.id !== id)?.id || '';
      setToCardId(nextTo);
    }
  };

  const handleSelectTo = (id: string) => {
    haptic();
    setToCardId(id);
    if (fromCardId === id) {
      const nextFrom = debitCards.find((d) => d.id !== id)?.id || '';
      setFromCardId(nextFrom);
    }
  };

  const handleSwap = () => {
    if (!fromCardId || !toCardId) return;
    haptic();
    const prevFrom = fromCardId;
    setFromCardId(toCardId);
    setToCardId(prevFrom);
  };

  const fromBalance = fromCardId ? getDebitCardBalance(fromCardId) : 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!fromCardId || !toCardId) {
      return setError('Please select both source and destination accounts.');
    }
    if (fromCardId === toCardId) {
      return setError('Source and destination accounts must be different.');
    }
    const numAmt = parseFloat(amount.replace(/[^0-9.]/g, ''));
    if (!numAmt || numAmt <= 0) {
      return setError('Please enter a valid amount to move.');
    }
    if (!date) {
      return setError('Please select a date.');
    }

    setSaving(true);
    try {
      await recordAccountTransfer({
        fromCardId,
        toCardId,
        amount: numAmt,
        date,
        notes
      });
      onClose();
    } catch (err) {
      setError((err as Error).message || 'Failed to record transfer. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalSheet open={open} title="Move Money" onClose={onClose} small>
      {debitCards.length < 2 ? (
        <div className="transfer-empty-state">
          <div className="transfer-empty-title">Add a second account to move money</div>
          <p className="transfer-empty-sub">
            Transfers shift balances between your Bank, Debit, E-Wallet, or Cash accounts without affecting monthly income or spending totals.
          </p>
          <button
            type="button"
            className="btn-primary"
            style={{ marginTop: '0.25rem' }}
            onClick={() => {
              haptic();
              onClose();
              onAddAccount();
            }}
          >
            Add Another Account
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
          {error && (
            <div className="auth-error" style={{ display: 'block', marginTop: 0 }}>
              {error}
            </div>
          )}

          <div className="input-group" style={{ marginBottom: 0 }}>
            <label id="transfer-from-label">From Account</label>
            <div className="transfer-acct-grid" role="radiogroup" aria-labelledby="transfer-from-label">
              {debitCards.map((acct) => {
                const active = fromCardId === acct.id;
                const bal = getDebitCardBalance(acct.id);
                return (
                  <button
                    key={acct.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    className={`transfer-acct-tile${active ? ' active' : ''}`}
                    onClick={() => handleSelectFrom(acct.id)}
                  >
                    <span className="transfer-acct-name">{acct.name}</span>
                    <span className="transfer-acct-bal">{formatCurrency(bal, settings.currency)}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="transfer-swap-row">
            <span className="transfer-swap-line" aria-hidden="true" />
            <button
              type="button"
              className="transfer-swap-btn"
              aria-label="Swap source and destination accounts"
              title="Swap accounts"
              onClick={handleSwap}
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M7 16V4m0 0L3 8m4-4l4 4" />
                <path d="M17 8v12m0 0l4-4m-4 4l-4-4" />
              </svg>
            </button>
            <span className="transfer-swap-line" aria-hidden="true" />
          </div>

          <div className="input-group" style={{ marginBottom: 0 }}>
            <label id="transfer-to-label">To Account</label>
            <div className="transfer-acct-grid" role="radiogroup" aria-labelledby="transfer-to-label">
              {debitCards.map((acct) => {
                const active = toCardId === acct.id;
                const bal = getDebitCardBalance(acct.id);
                return (
                  <button
                    key={acct.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    className={`transfer-acct-tile${active ? ' active' : ''}`}
                    onClick={() => handleSelectTo(acct.id)}
                  >
                    <span className="transfer-acct-name">{acct.name}</span>
                    <span className="transfer-acct-bal">{formatCurrency(bal, settings.currency)}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="input-group" style={{ marginBottom: 0 }}>
            <div className="transfer-amt-header">
              <label htmlFor="transfer-amount" style={{ marginBottom: 0 }}>
                Amount
              </label>
              {fromBalance > 0 && (
                <button
                  type="button"
                  className="transfer-all-btn"
                  onClick={() => {
                    haptic();
                    setAmount(fromBalance.toFixed(2));
                  }}
                >
                  Move all ({formatCurrency(fromBalance, settings.currency)})
                </button>
              )}
            </div>
            <div className="amount-input-wrap">
              <span className="currency-symbol">{settings.currency}</span>
              <input
                id="transfer-amount"
                type="text"
                inputMode="numeric"
                placeholder="0.00"
                value={amount}
                onChange={(e) => setAmount(formatCentInput(e.target.value))}
              />
            </div>
          </div>

          <div className="input-group" style={{ marginBottom: 0 }}>
            <label htmlFor="transfer-date">Date</label>
            <input id="transfer-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>

          <div className="input-group" style={{ marginBottom: 0 }}>
            <label htmlFor="transfer-notes">Note (optional)</label>
            <input
              id="transfer-notes"
              type="text"
              placeholder="e.g. Top up e-wallet, ATM cash"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>

          <button type="submit" className="btn-primary" style={{ marginTop: '0.15rem' }} disabled={saving}>
            {saving ? 'Moving...' : 'Move Money'}
          </button>
        </form>
      )}
    </ModalSheet>
  );
}
