const { createHandler } = require('@app-core/server');
const validator = require('@app-core/validator');
const { parseTransactionInstructions } = require('../../core/validator/transaction-parser');

const spec = `root {
  accounts[] {
    id string
    balance number
    currency string
  }
  instruction string
}`;

const parsedSpec = validator.parse(spec);

module.exports = createHandler({
  path: '/payment-instructions',
  method: 'post',
  middlewares: [],
  async handler(rc, helpers) {
    try {
      const data = validator.validate(rc.body, parsedSpec);
      const { instruction, accounts } = data;
      const transactionOperations = parseTransactionInstructions(instruction, accounts);
      if (!transactionOperations.length) throw new Error();
      const mainTxType = transactionOperations[0].operationType;
      const amount = transactionOperations[0].txLink.amount;
      const currency = transactionOperations[0].txLink.currency;
      const debit_account = transactionOperations.find(op => op.operationType === "DEBIT").accountId;
      const credit_account = transactionOperations.find(op => op.operationType === "CREDIT").accountId;
      const status = "success";
      const status_reason = "Transaction executed successfully";
      const status_code = "AP00";
      const operated_accounts = [];

      accounts.forEach(acc => {
        const balance_before = acc.balance;
        let balance = acc.balance;
        const transaction = transactionOperations.find(op => op.accountId === acc.id.toUpperCase());
        if (transaction && transaction.operationType === "DEBIT") {
          balance -= transaction.amount;
        }

        if (transaction && transaction.operationType === "CREDIT") {
          balance += transaction.amount;
        }

        operated_accounts.push({
          id: acc.id,
          balance,
          balance_before,
          currency: transaction.currency
        });
      });

      return {
        status: helpers.http_statuses.HTTP_200_OK,
        data: {
          type: mainTxType,
          amount,
          currency,
          debit_account,
          credit_account,
          execute_by: null,
          status,
          status_reason,
          status_code,
          accounts: operated_accounts
        }
      }
    }
    catch (e) {
      if (e.txNodes.length) {
        const mainTxType = e.txNodes[0]?.operationType || null;
        const amount = e.txNodes[0]?.amount || e.txNodes[0]?.txLink?.amount || null;
        const currency = e.txNodes[0]?.currency || e.txNodes[0]?.txLink?.currency || null;
        const debit_account = e.txNodes.find(op => op.operationType === "DEBIT")?.accountId || null;
        const credit_account = e.txNodes.find(op => op.operationType === "CREDIT")?.accountId || null;
        return {
          status: helpers.http_statuses.HTTP_400_BAD_REQUEST,
          data: {
            type: mainTxType,
            amount,
            currency,
            debit_account,
            credit_account,
            execute_by: null,
            status: "failed",
            status_reason: e.message,
            status_code: e.code,
            accounts: []
          }
        }
      }

      return {
        status: helpers.http_statuses.HTTP_400_BAD_REQUEST,
        data: {
          type: null,
          amount: null,
          currency: null,
          debit_account: null,
          credit_account: null,
          execute_by: null,
          status: "failed",
          status_reason: e.message,
          status_code: e.code,
          accounts: []
        }
      }
    }
  },
});
