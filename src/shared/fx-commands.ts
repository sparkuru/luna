import { DomainError } from './domain';
import { feeInBase } from './fx';
import type { FinanceTransaction } from './finance';

export type FxCommand =
  | { kind: 'exchange'; fromId: string; toId: string; date: string; notes: string;
      sourceMinor: string; receivedMinor: string; feeMinor: string; baseMinor: string; category?: string }
  | { kind: 'foreign'; type: 'income' | 'expense'; accountId: string; date: string; notes: string;
      originalCurrency: string; originalPrecision: number; originalMinor: string;
      actualMinor: string; baseMinor: string; category: string };

function positive(value: string): string {
  if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value))
    throw new DomainError('invalid-amount', 'Expected positive minor units.');
  return value;
}

export function fxPost(command: FxCommand): Pick<FinanceTransaction, 'fx' | 'splits' | 'movements' | 'date' | 'notes'> & {
  kind: 'post'; merchant: string; paymentMethod: string; id?: never; headId?: never;
} {
  const { date, notes, baseMinor, category } = command;
  positive(baseMinor);
  const common = { kind: 'post' as const, date, notes, merchant: '', paymentMethod: '' };
  if (command.kind === 'exchange') {
    const { sourceMinor, feeMinor, receivedMinor, fromId, toId } = command;
    positive(sourceMinor);
    if (feeMinor !== '0') positive(feeMinor);
    const fee = feeInBase(sourceMinor, feeMinor, baseMinor);
    if (feeMinor !== '0' && (!category || fee === '0'))
      throw new DomainError('invalid-amount', 'A fee needs a category and a representable base amount.');
    return {
      ...common, fx: { kind: 'exchange', sourceMinor, feeMinor, baseMinor },
      movements: [
        { accountId: fromId, amountMinor: String(-BigInt(sourceMinor) - BigInt(feeMinor)) },
        { accountId: toId, amountMinor: positive(receivedMinor) },
      ],
      splits: fee === '0' ? [] : [{ category: category!, amountMinor: '-' + fee }],
    };
  }
  const { type, originalCurrency, originalPrecision, originalMinor, actualMinor, accountId } = command;
  if (type !== 'expense' && type !== 'income') throw new DomainError('invalid-input', 'Invalid transaction type.');
  const sign = type === 'expense' ? '-' : '';
  return {
    ...common, fx: { kind: type, originalCurrency, originalPrecision, originalMinor: positive(originalMinor), baseMinor },
    movements: [{ accountId, amountMinor: sign + positive(actualMinor) }],
    splits: [{ category: command.category, amountMinor: sign + baseMinor }],
  };
}
