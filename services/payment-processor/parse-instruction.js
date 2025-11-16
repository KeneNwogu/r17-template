const crypto = require("crypto");

class SyntaxError extends Error {
    constructor(message, code, nodes) {
        super(message);
        this.name = 'SyntaxError';
        this.code = code ?? "SY03";
        this.txNodes = nodes;
    }
}

const tokens = new Set(['CREDIT', 'DEBIT', 'ON', 'FROM', 'ACCOUNT', 'TO', 'FOR']);
const currencies = new Set(['NGN', 'USD', 'GBP', 'GHS']);

/**
 * Parses a string value and returns an object indicating its type (number or date)
 * and the parsed value. Throws an error for invalid formats or values.
 *
 * (This version does NOT use a Regular Expression).
 *
 * @param {string} value The string to parse.
 * @returns {{type: 'number' | 'date' | 'currency', value: number | string}} An object with the determined type and parsed value.
 * @throws {Error} If the string is not a valid number or a valid 'YYYY-MM-DD' date string.
 */
function parseValue(value, prevToken, txNodes = null) {
    if (currencies.has(value)) {
        return {
            type: 'currency',
            value
        }
    }

    if (typeof value !== 'string' || value.trim() === '') {
        throw new SyntaxError('Input must be a non-empty string.', 'INVALID_INPUT', txNodes);
    }

    const numericValue = Number(value);

    if (!isNaN(numericValue) && isFinite(numericValue)) {
        return {
            type: 'number',
            value: numericValue
        };
    }

    if (prevToken === "DEBIT" || prevToken === "CREDIT") {
        throw new SyntaxError("Amount must be a positive integer", "AM01", txNodes);
    }

    const parts = value.split('-');
    if (parts.length !== 3) {
        throw new SyntaxError(`Invalid format. Value must be a valid number or a 'YYYY-MM-DD' date string: ${value}`, 'DT01', txNodes);
    }

    const [yearStr, monthStr, dayStr] = parts;

    if (yearStr.length !== 4 || monthStr.length !== 2 || dayStr.length !== 2) {
        throw new SyntaxError(`Invalid format. Expected 'YYYY-MM-DD', received: ${value}`, 'DT01', txNodes);
    }

    if (isNaN(Number(yearStr)) || yearStr.includes('.') ||
        isNaN(Number(monthStr)) || monthStr.includes('.') ||
        isNaN(Number(dayStr)) || dayStr.includes('.')) {
        throw new SyntaxError(`Invalid date components. Parts must be integers: ${value}`, 'DT01', txNodes);
    }

    const date = new Date(value);

    if (isNaN(date.getTime())) {
        throw new SyntaxError(`Invalid date components provided: ${value}.`, 'DT01', txNodes);
    }

    const year = parseInt(yearStr);
    const month = parseInt(monthStr);
    const day = parseInt(dayStr);

    if (date.getFullYear() === year && date.getMonth() + 1 === month && date.getDate() === day) {
        return {
            type: 'date',
            value: value
        };
    } else {
        throw new SyntaxError(`Invalid date value (e.g., non-existent day or month): ${value}.`, 'DT01', txNodes);
    }
}

function validateAccountId(account, validAccounts, txCurrency, txNodes = null) {
    if (typeof account !== 'string' || account.length === 0) {
        throw new SyntaxError('Account ID must be a non-empty string.', 'INVALID_ACCOUNT_ID_FORMAT', txNodes);
    }

    for (const char of account) {
        const isLetter = (char >= 'a' && char <= 'z') || (char >= 'A' && char <= 'Z');
        const isNumber = char >= '0' && char <= '9';
        const isAllowedSymbol = char === '-' || char === '.' || char === '@';

        if (!isLetter && !isNumber && !isAllowedSymbol) {
            throw new SyntaxError(`Account ID "${account}" contains an invalid character: "${char}".`, 'AC04', txNodes);
        }
    }

    const matchedAccount = validAccounts.find(a => {
        return a.id.toUpperCase() === account
    })

    if (!matchedAccount)
        throw new SyntaxError("Account not found", "AC03", txNodes);

    if (txCurrency && matchedAccount.currency !== txCurrency)
        throw new SyntaxError("Account currency mismatch", "CU01", txNodes)

    return account;
}

function parseTransactionInstructions(instruction, accounts) {
    const transactionNodes = [];
    let txLink = null; // every instruction must have a txLink;
    const transactionAccounts = new Set();
    let transactionCurrency = null;
    // { 
    // operationType: CREDIT | DEBIT, 
    // scheduledDate: Date = null, 
    // amount: number 
    // parentTxRef?: string
    // completedNode: boolean = false
    // currency: string
    // accountId: string
    // linkInfo: txLink (reference, currency, amount)
    // isRoot: boolean;
    // }

    const instructions = instruction.toUpperCase()
        .trim().split(" ").filter(i => i !== "");

    instructions.forEach((instrc, index) => {
        const latestTransaction = transactionNodes[transactionNodes.length - 1];
        const prevToken = instructions[index - 1];
        const nextToken = instructions[index + 1];
        
        let prevOperation = null;

        if (!tokens.has(instrc)) {
            if (!transactionNodes.length)
            throw new SyntaxError('Malformed instruction.', 'SY03', transactionNodes);

            // handle assigning to previous node;
            // validate the data type (date or number)
            try {
                const value = parseValue(instrc, prevOperation, transactionNodes);
                if (value.type === 'date') {
                    // set scheduled date of all transactions
                    if (prevToken !== "ON") throw new SyntaxError("Date values must be preceded by ON keyword.", "DATE_WITHOUT_ON", transactionNodes);
                    if (!txLink) throw new SyntaxError("ON keyword can only be used after a transaction link is established with FOR.", "ON_WITHOUT_FOR", transactionNodes);
                    if (txLink.scheduledDate) throw new SyntaxError("Scheduled date has been previously defined for this transaction.", "DUPLICATE_SCHEDULED_DATE", transactionNodes);
                    txLink.scheduledDate = value.value;
                }

                if (value.type === 'number') {
                    if (value.value <= 0) throw new SyntaxError("Amount must be a positive integer", "AM01", transactionNodes);
                    latestTransaction.amount = parseFloat(value.value);
                    if (!nextToken) throw new SyntaxError("Unexpected EOF", null, transactionNodes);
                    if (!currencies.has(nextToken)) throw new SyntaxError(`Unsupported currency: ${nextToken}`, "CU02", transactionNodes);
                }

                if (value.type === 'currency') {
                    latestTransaction.currency = value.value;
                    transactionCurrency = value.value;
                    if (transactionCurrency && transactionCurrency !== value.value) {
                        throw new SyntaxError("Account currency mismatch", "CU01", transactionNodes);
                    }
                }
            } catch (error) {
                if (prevToken !== "ACCOUNT") throw error;
                return;
            }
        }

        prevOperation = instrc;
        if (!nextToken && tokens.has(instrc)) throw new SyntaxError(`Unexpected EOF. ${instrc}`, null, transactionNodes);

        // handle association tokens FROM, FOR and TO
        if (instrc === "FROM") {
            // latest node must be DEBIT
            if (latestTransaction.operationType !== "DEBIT") {
                throw new SyntaxError("FROM keyword must be preceded by a DEBIT operation.", "SY03", transactionNodes);
            }

            return;
        }

        if (instrc === "TO") {
            // latest node must be CREDIT
            if (latestTransaction.operationType !== "CREDIT")
                throw new SyntaxError("TO keyword must be preceded by a CREDIT operation.", "SY02", transactionNodes);
            return;
        }

        if (instrc === "FOR") {
            if (txLink) throw new SyntaxError("Transaction instruction can only have one FOR keyword for linking.", "MULTIPLE_FOR_KEYWORDS", transactionNodes);

            // associate the two nodes with a parent transaction ref
            if (!latestTransaction) throw new SyntaxError("FOR keyword must be preceded by a transaction operation (CREDIT or DEBIT).", "FOR_WITHOUT_OPERATION");

            const rootTransaction = transactionNodes.filter(t => t.isRoot);
            if (rootTransaction.length !== 1) throw new SyntaxError("Could not determine a single root transaction before FOR keyword.", "INVALID_ROOT_TRANSACTION", transactionNodes);

            txLink = {
                amount: latestTransaction.amount,
                currency: latestTransaction.currency,
                reference: rootTransaction[0].txRef ?? crypto.randomBytes(6).toString('hex'),
                scheduledDate: null
            }

            return;
        }

        if (instrc === "ACCOUNT") {
            // syntax validation;
            if (prevToken !== "FROM" && prevToken !== "TO")
                throw new SyntaxError("ACCOUNT keyword must be preceded by 'FROM' or 'TO' keywords.", null, transactionNodes);

            // verify account id
            const accountId = nextToken;
            if (!accountId || tokens.has(accountId)) throw new SyntaxError("ACCOUNT keyword must be followed by a valid account identifier.", null, transactionNodes);
            // verify account id
            if (transactionAccounts.has(accountId)) throw new SyntaxError("Debit and credit accounts must differ", "AC02", transactionNodes);
            latestTransaction.accountId = validateAccountId(accountId, accounts, transactionCurrency, transactionNodes);

            //
            transactionAccounts.add(accountId);
            return;
        }

        if (instrc === "ON") {
            if (!transactionNodes.length) throw new SyntaxError("Invalid keyword order", "SY02", transactionNodes);
            if (!txLink) throw new SyntaxError("Invalid keyword order", "SY02", transactionNodes);
        }

        if (instrc === "CREDIT" || instrc === "DEBIT") {
            const tx = {
                txRef: crypto.randomBytes(6).toString('hex'),
                completedNode: false,
                scheduledDate: null,
                amount: txLink ? txLink.amount : null,
                parentTxRef: txLink ? txLink.reference : null,
                operationType: instrc,
                currency: txLink ? txLink.currency : null,
                txLink,
                isRoot: !txLink
            }

            transactionNodes.push(tx);
        }
    })

    if (!txLink) throw new SyntaxError("Transaction instruction must contain a FOR keyword to link operations.", "SY01", transactionNodes);

    const expectedKeywordCounts = {
        'CREDIT': 1,
        'DEBIT': 1,
        'FROM': 1,
        'TO': 1,
        'ACCOUNT': 2,
        'FOR': 1
    };

    const keywordCounts = instructions.reduce((counts, token) => {
        if (tokens.has(token)) {
            counts[token] = (counts[token] || 0) + 1;
        }
        return counts;
    }, {});

    for (const [keyword, expectedCount] of Object.entries(expectedKeywordCounts)) {
        const actualCount = keywordCounts[keyword] || 0;
        if (actualCount !== expectedCount) {
            if (actualCount === 0) {
                throw new SyntaxError(`Missing required keyword: '${keyword}'.`, 'SY01', transactionNodes);
            }
            let message = `Instruction must contain exactly ${expectedCount} '${keyword}' keyword(s). Found ${actualCount}.`;
            let code = 'SY03';
            if (keyword === 'FOR') {
                message = 'Transaction instruction must contain exactly one FOR keyword to link operations.';
                code = 'SY01';
            }
            throw new SyntaxError(message, code, transactionNodes);
        }
    }

    if ((keywordCounts['ON'] || 0) > 1) {
        throw new SyntaxError("Instruction can contain at most one 'ON' keyword.", 'SY03', transactionNodes);
    }

    if(transactionNodes.filter(t => {
        const isDebitTx = t.operationType === "DEBIT";
        const account = accounts.find(a => a.id.toUpperCase() === t.accountId);

        if(!account) throw new SyntaxError("Account not found", "AC03", transactionNodes);

        return isDebitTx && account.balance < txLink.amount
    }).length)
    if(transactionNodes.filter(t => {
        const isDebitTx = t.operationType === "DEBIT";
        const account = accounts.find(a => a.id.toUpperCase() === t.accountId);
        return isDebitTx && account.balance < txLink.amount
    }).length) throw new SyntaxError("Insufficient funds in debit account", "AC01", transactionNodes);

    return transactionNodes.map(t => ({
        ...t,
        scheduledDate: txLink.scheduledDate,
        txLink
    }));
}


module.exports = {
    SyntaxError,
    parseTransactionInstructions
}