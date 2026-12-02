import React, { useEffect, useState } from 'react';
import { ModalSheet } from '@/components/modals/ModalSheet';
import { useFinance } from '@/context/FinanceContext';
import { formatCentInput, haptic, todayISO } from '@/utils/format';

interface PayCreditCardModalProps {
  cardId: string | null;
  onClose: () => void;
}

export function PayCreditCardModal({ cardId, onClose }: PayCreditCardModalProps) {
  const { settings, debitCards, getCardNameById, getCardOutstanding, recordCardPayment } = useFinance();
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(todayISO());
  const [fromDebitId, setFromDebitId] = useState<string>('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!cardId) return;
    const due = getCardOutstanding(cardId);
    setAmount(due > 0 ? due.toFixed(2) : '');
    setDate(todayISO());
    setFromDebitId(debitCards[0]?.id || '');
    setError('');
  }, [cardId, debitCards, getCardOutstanding]);

  if (!cardId) return null;
  const cardName = getCardNameById(cardId);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const num = parseFloat(amount.replace(/[^0-9.]/g, ''));
    if (Number.isNaN(num) || num <= 0) return setError('Please enter a valid payment amount.');
    if (!date) return setError('Please select a payment date.');

    setSaving(true);
    try {
      await recordCardPayment(cardId, num, date, fromDebitId || null);
      onClose();
    } catch {
      setError('Failed to record payment. Try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalSheet open={Boolean(cardId)} title={`Pay ${cardName} Bill`} onClose={onClose} small>
      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
        {error && (
          <div className="auth-error" style={{ display: 'block', marginTop: 0 }}>
            {error}
          </div>
        )}
        <p style={{ color: 'var(--ink-secondary)', fontSize: '0.84rem', lineHeight: 1.45, margin: 0 }}>
          Records a bill payment to reduce your {cardName} balance.
        </p>

        {debitCards.length > 0 && (
          <div className="input-group" style={{ marginBottom: 0 }}>
            <label id="cc-pay-from-label">Pay From Account</label>
            <div className="tx-cc-grid" role="radiogroup" aria-labelledby="cc-pay-from-label">
              {debitCards.map((acct) => {
                const isActive = fromDebitId === acct.id;
                return (
                  <button
                    key={acct.id}
                    type="button"
                    role="radio"
                    aria-checked={isActive}
                    className={`tx-cc-tile${isActive ? ' active' : ''}`}
                    onClick={() => {
                      haptic();
                      setFromDebitId(acct.id);
                    }}
                  >
                    <span className="tx-cc-tile-name">{acct.name}</span>
                    <svg
                      className="tx-cc-check"
                      width="14"
                      height="14"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.6"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="input-group" style={{ marginBottom: 0 }}>
          <label htmlFor="cc-pay-amt">Payment Amount</label>
          <div className="amount-input-wrap">
            <span className="currency-symbol">{settings.currency}</span>
            <input
              id="cc-pay-amt"
              type="text"
              placeholder="0.00"
              inputMode="numeric"
              value={amount}
              onChange={(e) => setAmount(formatCentInput(e.target.value))}
            />
          </div>
        </div>

        <div className="input-group" style={{ marginBottom: 0 }}>
          <label htmlFor="cc-pay-date">Payment Date</label>
          <input id="cc-pay-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </div>

        <button type="submit" className="btn-primary" disabled={saving}>
          {saving ? 'Saving…' : 'Record Payment'}
        </button>
      </form>
    </ModalSheet>
  );
}
