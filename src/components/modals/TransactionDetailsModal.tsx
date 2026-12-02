import { ModalSheet } from '@/components/modals/ModalSheet';
import { useFinance } from '@/context/FinanceContext';
import type { Transaction } from '@/types/finance';
import { formatCurrency, formatDisplayDate, getTransferToCardId, haptic, isTransferTx, stripInternalNoteTags } from '@/utils/format';

interface TransactionDetailsModalProps {
  tx: Transaction | null;
  onClose: () => void;
  onEdit: (tx: Transaction) => void;
  onDelete: (tx: Transaction) => void;
}

export function TransactionDetailsModal({ tx, onClose, onEdit, onDelete }: TransactionDetailsModalProps) {
  const { settings, isCreditTx, getCardById, getCardNameById } = useFinance();
  if (!tx) return null;

  const isTransfer = isTransferTx(tx);
  const isExpense = tx.type === 'expense';
  const linkedCard = getCardById(tx.cardId);
  const transferToId = isTransfer ? getTransferToCardId(tx.notes) : null;
  const transferToCard = transferToId ? getCardById(transferToId) : undefined;

  let payLabel = 'Cash / Bank';
  if (tx.paymentMethod === 'mykasih') {
    payLabel = 'MyKasih';
  } else if (isCreditTx(tx)) {
    payLabel = `Credit Card (${getCardNameById(tx.cardId)})`;
  } else if (linkedCard) {
    const sub = linkedCard.subType || (linkedCard.cardType === 'debit' ? 'Bank' : 'Card');
    payLabel = `${linkedCard.name} (${sub})`;
  }

  const displayNotes = stripInternalNoteTags(tx.notes);

  return (
    <ModalSheet open={Boolean(tx)} title={isTransfer ? 'Transfer Details' : 'Transaction Details'} onClose={onClose} small>
      <div style={{ textAlign: 'center', marginBottom: '0.5rem' }}>
        <div
          style={{
            fontFamily: 'Outfit, sans-serif',
            fontSize: '1.85rem',
            fontWeight: 800,
            color: isTransfer ? 'var(--ink-primary)' : isExpense ? 'var(--expense)' : 'var(--income)'
          }}
        >
          {isTransfer ? '' : isExpense ? '-' : '+'}
          {formatCurrency(tx.amount, settings.currency)}
        </div>
        <div style={{ fontSize: '1rem', fontWeight: 700, marginTop: '0.25rem' }}>{tx.description}</div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem', background: 'var(--bg-elevated)', padding: '0.9rem 1rem', borderRadius: 12, fontSize: '0.86rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
          <span style={{ color: 'var(--ink-secondary)' }}>Category</span>
          <strong>{tx.category}</strong>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
          <span style={{ color: 'var(--ink-secondary)' }}>Date</span>
          <strong>{formatDisplayDate(tx.date)}</strong>
        </div>
        {isTransfer ? (
          <>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--ink-secondary)' }}>From</span>
              <strong>{linkedCard?.name || getCardNameById(tx.cardId)}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--ink-secondary)' }}>To</span>
              <strong>{transferToCard?.name || (transferToId ? getCardNameById(transferToId) : 'Account')}</strong>
            </div>
          </>
        ) : (
          (isExpense || linkedCard) && (
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--ink-secondary)' }}>{isExpense ? 'Payment' : 'Account'}</span>
              <strong>{payLabel}</strong>
            </div>
          )
        )}
        {displayNotes && (
          <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: '0.55rem', marginTop: '0.2rem' }}>
            <div style={{ color: 'var(--ink-secondary)', fontSize: '0.78rem', marginBottom: '0.2rem' }}>Notes</div>
            <div>{displayNotes}</div>
          </div>
        )}
      </div>

      <div style={{ display: 'flex', gap: '0.55rem', marginTop: '0.35rem' }}>
        {!isTransfer && (
          <button
            type="button"
            className="btn-primary"
            style={{ flex: 2, marginTop: 0 }}
            onClick={() => {
              haptic();
              onClose();
              onEdit(tx);
            }}
          >
            Edit
          </button>
        )}
        <button
          type="button"
          className="btn-danger"
          style={{ flex: 1 }}
          onClick={() => {
            haptic();
            onClose();
            onDelete(tx);
          }}
        >
          Delete
        </button>
      </div>
    </ModalSheet>
  );
}
