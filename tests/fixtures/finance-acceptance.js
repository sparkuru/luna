// Evaluate in an isolated Luna renderer on a newly created synthetic CNY ledger.
// Calling again after restart with true only reads and verifies the saved ledger.
async function financeAcceptance(readOnly = false) {
  const api = window.lunaLedger;
  const get = month => api.getSnapshot(month);
  const check = (ok, message) => { if (!ok) throw new Error(message); };
  const first = await get('2020-12');
  check(first.workspace?.name === 'P7 Synthetic' && first.workspace.currency === 'CNY' &&
    first.workspace.precision === 2, 'Use a dedicated P7 Synthetic CNY ledger');
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  let backupBytes = 0;
  if (!readOnly) {
    check(!first.transactions.length && !first.finance && !first.conflictCount, 'Expected empty ledger');
    const save = command => api.saveFinance(command);
    const ordinary = (type, amountMinor, date) => api.createTransaction({
      type, date, amountMinor, splits: [{ category: type + ':0', amountMinor }],
    });
    await ordinary('income', '800000', '2020-12-05');
    for (const n of ['200000', '800', '2500', '29900', '600', '328200'])
      await ordinary('expense', n, '2020-12-07');
    const open = async (name, openingMinor, openingDate, accountKind = 'asset', currency = 'CNY') => {
      await save({ kind: 'open', accountKind, name, openingDate, openingMinor, currency, precision: 2 });
      return (await get('2025-12')).finance.accounts.find(a => a.name === name).id;
    };
    const leg = (accountId, amountMinor) => ({ accountId, amountMinor });
    const post = (date, notes, movements, amountMinor) => save({ kind: 'post', date, notes, movements,
      splits: amountMinor ? [{ category: amountMinor.startsWith('-') ? 'expense:0' : 'income:0', amountMinor }] : [] });
    const settle = async (notes, date, accountId, cashAccountId, principalMinor) => {
      const originId = (await get('2025-12')).finance.entries.find(e => e.notes === notes).id;
      await save({ kind: 'settle', date, originId, accountId, cashAccountId, notes: 'Settle ' + notes, principalMinor });
    };
    const day = '2021-05-01';
    const payroll = await open('Payroll', '800000', day);
    const savings = await open('Savings', '6000000', day);
    const wallet = await open('Wallet', '50000', day);
    await open('Other wallet', '150000', day);
    const cash = await open('Cash', '20000', day);
    await post(day, 'Pay', [leg(payroll, '1500000')], '1500000');
    for (const [to, n] of [[savings, '1000000'], [wallet, '50000'], [cash, '30000']])
      await post(day, 'Move', [leg(payroll, '-' + n), leg(to, n)]);
    await post(day, 'Dinner', [leg(wallet, '-10000')], '-10000');
    check((await get('2021-05')).finance.netMinor === '8510000', 'Payday net');
    const card = await open('Card', '0', '2022-12-01', 'liability');
    const bank = await open('Bank', '2000000', '2022-12-01');
    await open('Mobile', '100000', '2022-12-01');
    for (const n of ['500000', '30000', '40000']) {
      await post('2022-12-10', 'Card ' + n, [leg(card, '-' + n)], '-' + n);
      await settle('Card ' + n, '2023-01-10', card, bank, n);
    }
    const due = await open('Due', '0', '2023-02-01', 'receivable');
    await post('2023-02-01', 'Trip', [leg(bank, '-228000'), leg(due, '198000')], '-30000');
    await settle('Trip', '2023-02-02', due, bank, '198000');
    await post('2023-02-03', 'Loan', [leg(bank, '-300000'), leg(due, '300000')]);
    await settle('Loan', '2023-02-04', due, bank, '100000');
    const date = '2024-03-01';
    const fromId = await open('Singapore', '200000', date, 'asset', 'SGD');
    const toId = await open('China', '0', date);
    const headId = (await get('2024-03')).finance.accounts.find(a => a.id === fromId).headId;
    await save({ kind: 'value', accountId: fromId, date, headId, rate: '5.5' });
    await save({ kind: 'exchange', fromId, toId, date, sourceMinor: '100000', receivedMinor: '538000',
      baseMinor: '538000', feeMinor: '300', category: 'expense:0', notes: 'Exchange' });
    await save({ kind: 'foreign', type: 'expense', accountId: toId, date, originalCurrency: 'USD',
      originalPrecision: 2, originalMinor: '2000', actualMinor: '14560', baseMinor: '14560',
      category: 'expense:1', notes: 'Subscription' });
    await save({ kind: 'category-budget', category: 'expense:0', month: '2025-12', limitMinor: '25000', headIds: [] });
    const image = await api.stageTransactionImage('p7-receipt', Uint8Array.from(atob(png), c => c.charCodeAt(0)), 'image/png', 1, 1);
    await api.createTransaction({ type: 'expense', date: '2025-12-01', amountMinor: '58600', notes: 'Receipt',
      splits: ['23600', '18000', '17000'].map((amountMinor, i) => ({ amountMinor, category: 'expense:' + i })),
      attachments: [{ draftToken: image.draftToken }] });
    const password = 'synthetic-acceptance';
    const out = await api.beginBackupExport(password);
    const chunks = [];
    for (;;) {
      const chunk = await api.readBackupChunk(out.jobId, chunks.length);
      chunks.push(chunk.bytes);
      backupBytes += chunk.bytes.length;
      if (chunk.eof) break;
    }
    await api.finishBackupExport(out.jobId);
    check(backupBytes === out.totalBytes, 'Backup size');
    const incoming = await api.beginBackupImport(backupBytes, password);
    for (const [i, bytes] of chunks.entries()) await api.appendBackupChunk(incoming.jobId, i, bytes);
    const receipt = await api.finishBackupImport(incoming.jobId);
    check(receipt.attachmentCount === 1, 'Restored receipt');
  }
  const months = { '2020-12': ['800000', '562000'], '2021-05': ['1500000', '10000'],
    '2022-12': ['0', '570000'], '2023-01': ['0', '0'], '2023-02': ['0', '30000'],
    '2024-03': ['0', '16174'], '2025-12': ['0', '58600'] };
  for (const [month, [income, expense]] of Object.entries(months)) {
    const { summary } = await get(month);
    check(summary.totalIncomeMinor === income && summary.totalExpenseMinor === expense, 'Monthly totals ' + month);
  }
  const { transactions, finance, conflictCount, categoryBudgets } = await get('2025-12');
  check(!conflictCount && !finance.incomplete && finance.netMinor === '11081790', 'Combined balances');
  const byName = Object.fromEntries(finance.accounts.map(a => [a.name, a.balanceMinor]));
  check(byName.Card === '0' && byName.Due === '200000' && byName.Singapore === '99700' &&
    byName.Payroll === '1220000' && byName.Wallet === '90000', 'Account balances');
  check(categoryBudgets[0].limitMinor === '25000' && transactions.length === 16 && finance.entries.length === 17, 'Record counts');
  const row = transactions.find(t => t.notes === 'Receipt');
  check(row.splits.map(s => s.amountMinor).join() === '-23600,-18000,-17000', 'Receipt splits');
  const { bytes } = await api.readTransactionImage(row.id, row.attachments[0].id);
  const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), n => n.toString(16).padStart(2, '0')).join('');
  check(digest === '431ced6916a2a21a156e38701afe55bbd7f88969fbbfc56d7fe099d47f265460', 'PNG digest');
  return { months: Object.keys(months).length, records: transactions.length, entries: finance.entries.length,
    accounts: finance.accounts.length, net: finance.netMinor, conflictCount, digest, backupBytes };
}
