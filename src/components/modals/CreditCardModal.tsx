import React, { useEffect, useRef, useState } from 'react';
import { ModalSheet } from '@/components/modals/ModalSheet';
import { useFinance } from '@/context/FinanceContext';
import type { CardColor, CardKind, CreditCard, DebitSubType } from '@/types/finance';
import { WALLET_CARD_COLORS, inferBankCardColor } from '@/utils/categories';
import { haptic } from '@/utils/format';

interface CreditCardModalProps {
  open: boolean;
  editingCard: CreditCard | null;
  initialKind?: CardKind;
  onClose: () => void;
}

const DEBIT_SUBTYPES: readonly DebitSubType[] = ['Bank', 'Debit Card', 'E-Wallet', 'Cash'];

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
          setSubType(DEBIT_SUBTYPES.includes(st) ? st : 'Bank');
          setBalance(getDebitCardBalance(editingCard.id).toFixed(2));
          setLimit('');
          setDueDay('25');
        } else {
          setSubType('Bank');
          setBalance('');
          setLimit(String(getCardLimit(editingCard).toFixed(2)));
          setDueDay(String(getCardDueDay(editingCard)));
        }
      } else {
        setKind(initialKind);
        setSubType('Bank');
        setName('');
        setLast4('');
        setBalance('');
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
            color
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
              <div className="tx-cat-grid" role="radiogroup" aria-labelledby="debit-subtype-label">
                {DEBIT_SUBTYPES.map((st) => {
                  const active = subType === st;
                  return (
                    <button
                      key={st}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      className={`tx-cat-tile${active ? ' active' : ''}`}
                      style={{ minHeight: 38, padding: '0.35rem 0.75rem' }}
                      onClick={() => {
                        haptic();
                        setSubType(st);
                      }}
                    >
                      <span className="tx-cat-tile-label">{st}</span>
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
                  inputMode="decimal"
                  placeholder="0.00"
                  value={balance}
                  onChange={(e) => setBalance(e.target.value)}
                />
              </div>
            </div>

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
                  inputMode="decimal"
                  placeholder="2000.00"
                  value={limit}
                  onChange={(e) => setLimit(e.target.value)}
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
          <label>Card Theme</label>
          <div className="cc-color-picker" role="radiogroup" aria-label="Card color theme">
            {WALLET_CARD_COLORS.map((c) => (
              <button
                key={c.key}
                type="button"
                role="radio"
                aria-checked={color === c.key}
                aria-label={c.label}
                title={c.label}
                className={`cc-color-swatch${color === c.key ? ' active' : ''}`}
                style={{ background: c.gradient }}
                onClick={() => {
                  haptic();
                  setColorTouched(true);
                  setColor(c.key);
                }}
              />
            ))}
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
