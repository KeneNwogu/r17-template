// parseTransactionInstructions.test.js

const { parseTransactionInstructions, SyntaxError } = require('./parse-instruction');

// Mock accounts data for testing purposes
const mockAccounts = [
    // Valid instructions accounts
    { "id": "N90394", "balance": 1000, "currency": "USD" },
    { "id": "N9122", "balance": 500, "currency": "USD" },
    { "id": "acc-002", "balance": 1500, "currency": "NGN" },
    { "id": "acc-001", "balance": 2000, "currency": "NGN" },
    { "id": "a", "balance": 100, "currency": "USD" },
    { "id": "b", "balance": 200, "currency": "USD" },
    { "id": "xyz@bank", "balance": 500, "currency": "GBP" },
    { "id": "abc", "balance": 600, "currency": "GBP" },
    { "id": "A-GHS", "balance": 100, "currency": "GHS" },
    { "id": "B-GHS", "balance": 100, "currency": "GHS" },
    { "id": "acct-1", "balance": 1000, "currency": "USD" },
    { "id": "acct-2", "balance": 2000, "currency": "USD" },

    // Generic accounts for various tests (USD)
    { "id": "A-USD", "balance": 100, "currency": "USD" },
    { "id": "B-USD", "balance": 200, "currency": "USD" },

    // Generic accounts for various tests (GBP)
    { "id": "A-GBP", "balance": 100, "currency": "GBP" },
    { "id": "B-GBP", "balance": 200, "currency": "GBP" },

    // For currency mismatch test
    { "id": "N1", "balance": 100, "currency": "USD" },
    { "id": "N2", "balance": 100, "currency": "NGN" },

    // For account not found test
    { "id": "real", "balance": 100, "currency": "USD" },

    // For insufficient funds test
    { "id": "lowBal", "balance": 100, "currency": "USD" },
    { "id": "highBal", "balance": 5000, "currency": "USD" },

    // For same account test
    { "id": "acc", "balance": 500, "currency": "NGN" },
    { "id": "A", "balance": 500, "currency": "USD" },
];

//
// Helper to assert error codes
//
function expectError(input, code) {
    try {
        parseTransactionInstructions(input, mockAccounts);
        throw new Error("Jest failed error.");
    } catch (error) {
        expect(error).toBeInstanceOf(SyntaxError);
        expect(error.name).toBe('SyntaxError');
        if(code){
            expect(error.code).toBe(code);
        }
    }
}

//
// Helper to assert valid parses
//
function expectValid(input) {
    expect(() => parseTransactionInstructions(input, mockAccounts)).not.toThrow();
}

describe("Transaction DSL Parsing", () => {

    // ============================================================
    // VALID INSTRUCTIONS
    // ============================================================
    describe("Valid Instructions", () => {
        const valid = [
            "DEBIT 500 USD FROM ACCOUNT N90394 FOR CREDIT TO ACCOUNT N9122 ON 2026-09-20",
            "CREDIT 450 NGN TO ACCOUNT acc-002 FOR DEBIT FROM ACCOUNT acc-001 ON 2026-02-21",
            "DEBIT 30 USD FROM ACCOUNT a FOR CREDIT TO ACCOUNT b",
            "credit 100 gbp to account xyz@bank for debit from account abc",
            "Debit 1 GHS From Account A-GHS For Credit To Account B-GHS",
            "CREDIT 999 USD TO ACCOUNT acct-1 FOR DEBIT FROM ACCOUNT acct-2"
        ];

        test.each(valid)("Should parse valid instruction: %s", (input) => {
            expectValid(input);
        });
    });

    // ============================================================
    // AMOUNT ERRORS
    // ============================================================
    describe("Amount Errors (AM01)", () => {
        const cases = [
            "DEBIT -10 USD FROM ACCOUNT A-USD FOR CREDIT TO ACCOUNT B-USD",
            "DEBIT 0 USD FROM ACCOUNT A-USD FOR CREDIT TO ACCOUNT B-USD",
            // "DEBIT 12.5 USD FROM ACCOUNT A FOR CREDIT TO ACCOUNT B",
            "DEBIT five USD FROM ACCOUNT A-USD FOR CREDIT TO ACCOUNT B-USD",
            "DEBIT FIFTY USD FROM ACCOUNT A-USD FOR CREDIT TO ACCOUNT B-USD"
        ];

        test.each(cases)("AM01: %s", (input) => expectError(input));
    });


    // ============================================================
    // CURRENCY ERRORS
    // ============================================================
    describe("Currency Errors", () => {

        describe("Unsupported currency (CU02)", () => {
            const cases = [
                "DEBIT 10 EUR FROM ACCOUNT A-USD FOR CREDIT TO ACCOUNT B-USD",
                "DEBIT 20 JPY FROM ACCOUNT A-USD FOR CREDIT TO ACCOUNT B-USD"
            ];
            test.each(cases)("CU02: %s", (input) => expectError(input, "CU02"));
        });

        describe("Currency mismatch (CU01)", () => {
            test("CU01 - mismatched currencies between accounts", () => {
                // You will probably mock account lookup here
                expectError(
                    "DEBIT 10 USD FROM ACCOUNT N1 FOR CREDIT TO ACCOUNT N2",
                    "CU01"
                );
            });
        });
    });


    // ============================================================
    // ACCOUNT ERRORS
    // ============================================================
    describe("Account Errors", () => {

        describe("AC03 - Account not found", () => {
            const cases = [
                "DEBIT 10 USD FROM ACCOUNT ghost FOR CREDIT TO ACCOUNT real",
                "CREDIT 4 NGN TO ACCOUNT acc9 FOR DEBIT FROM ACCOUNT missing",
            ];
            test.each(cases)("AC03: %s", (input) => expectError(input, "AC03"));
        });

        describe("AC04 - Invalid account ID format", () => {
            const cases = [
                "DEBIT 10 USD FROM ACCOUNT 😅 FOR CREDIT TO ACCOUNT B",
                "DEBIT 10 USD FROM ACCOUNT acc!! FOR CREDIT TO ACCOUNT b",
                `DEBIT 10 USD FROM ACCOUNT "" FOR CREDIT TO ACCOUNT b`,
            ];
            test.each(cases)("AC04: %s", (input) => expectError(input, "AC04"));
        });

        describe("AC02 - Debit and credit accounts must differ", () => {
            const cases = [
                "DEBIT 10 USD FROM ACCOUNT A FOR CREDIT TO ACCOUNT A",
                "CREDIT 40 NGN TO ACCOUNT acc FOR DEBIT FROM ACCOUNT acc"
            ];
            test.each(cases)("AC02: %s", (input) => expectError(input, "AC02"));
        });

        describe("AC01 - Insufficient funds", () => {
            test("AC01", () => {
                expectError(
                    "DEBIT 2000 USD FROM ACCOUNT lowBal FOR CREDIT TO ACCOUNT highBal",
                    "AC01"
                );
            });
        });
    });


    // ============================================================
    // DATE ERRORS
    // ============================================================
    describe("Date Errors (DT01)", () => {
        const cases = [
            "DEBIT 10 USD FROM ACCOUNT A-USD FOR CREDIT TO ACCOUNT B-USD ON 20-09-2026",
            "DEBIT 10 USD FROM ACCOUNT A-USD FOR CREDIT TO ACCOUNT B-USD ON 2026/09/20",
            "DEBIT 10 USD FROM ACCOUNT A-USD FOR CREDIT TO ACCOUNT B-USD ON tomorrow",
            "DEBIT 10 USD FROM ACCOUNT A-USD FOR CREDIT TO ACCOUNT B-USD ON 2026-13-01"
        ];
        test.each(cases)("DT01: %s", (input) => expectError(input, "DT01"));
    });


    // ============================================================
    // SYNTAX ERRORS (Missing Keywords)
    // ============================================================
    describe("Missing Keyword Errors (SY01)", () => {
        const cases = [
            "10 USD FROM ACCOUNT A FOR CREDIT TO ACCOUNT B",
            "DEBIT 10 USD ACCOUNT A FOR CREDIT TO ACCOUNT B",
            "DEBIT 10 USD FROM A FOR CREDIT TO B",
            "DEBIT 10 USD FROM ACCOUNT A CREDIT TO ACCOUNT B",
            "CREDIT 20 NGN TO ACCOUNT A FOR DEBIT ACCOUNT B",
        ];
        test.each(cases)("SY01: %s", (input) => expectError(input));
    });


    // ============================================================
    // SY02 ORDER ERRORS
    // ============================================================
    describe("Keyword Order Errors (SY02)", () => {
        const cases = [
            "DEBIT USD 50 FROM ACCOUNT A FOR CREDIT TO ACCOUNT B",
            "DEBIT 50 FROM ACCOUNT A USD FOR CREDIT TO ACCOUNT B",
            "DEBIT 50 USD ACCOUNT A FROM FOR CREDIT TO ACCOUNT B",
            "DEBIT 50 USD FROM ACCOUNT A FOR TO CREDIT ACCOUNT B",
            "CREDIT 40 NGN ACCOUNT A TO FOR DEBIT FROM ACCOUNT B",
        ];
        test.each(cases)("SY02: %s", (input) => expectError(input));
    });


    // ============================================================
    // GENERAL SYNTAX ERRORS (SY03)
    // ============================================================
    describe("General Syntax Errors (SY03)", () => {
        const cases = [
            "DEBIT 50 USD",
            "CREDIT TO ACCOUNT A 20 USD FROM ACCOUNT B",
            "DEBIT 50 USD FROM ACCOUNT A FOR BLAH BLAH ACCOUNT B",
            "DEBIT 50 USD FROM FROM ACCOUNT A FOR CREDIT TO ACCOUNT B",
            "RANDOM TEXT NOT DSL",
            "",
        ];
        test.each(cases)("SY03: %s", (input) => expectError(input));
    });


    // ============================================================
    // MIXED / EDGE CASES
    // ============================================================
    describe("Mixed / Edge Cases", () => {
        test("SY02", () => expectError("DEBIT 40 USD TO ACCOUNT A-USD FOR CREDIT FROM ACCOUNT B-USD"));

        test("SY03", () => expectError("CREDIT 10 USD TO ACCOUNT A"));

        test("SY03", () => expectError("DEBIT 10 USD FROM ACCOUNT A-USD FOR CREDIT TO ACCOUNT B-USD ON"));

        test("DT01", () =>
            expectError("DEBIT 10 USD FROM ACCOUNT A-USD FOR CREDIT TO ACCOUNT B-USD ON 202A-12-11")
        );

        test("SY03", () =>
            expectError("DEBIT 10 USD FROM ACCOUNT A-USD FOR CREDIT TO ACCOUNT B-USD EXTRA TOKEN")
        );

        test("AC04", () =>
            expectError("CREDIT 10 NGN TO ACCOUNT ??? FOR DEBIT FROM ACCOUNT ???", "AC04")
        );

        test("VALID (case-insensitive currency)", () => {
            expectValid("DEBIT 50 gbp FROM ACCOUNT A-GBP FOR CREDIT TO ACCOUNT B-GBP");
        });

        test("DT01 invalid date", () => {
            expectError("debit 40 usd from account a for credit to account b on 2026-02-30");
        });
    });
});
