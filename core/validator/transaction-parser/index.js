const tokens = new Set(['CREDIT', 'DEBIT', 'ON', 'FROM', 'ACCOUNT', 'TO', 'FOR'])

function parseTransactionInstructions(instruction){
    const transactionNodes = [];
    // { 
    // operationType: CREDIT | DEBIT, 
    // isScheduled: boolean = false, 
    // amount: number 
    // parentTxRef?: string
    // completedNode: boolean = false
    // }
    const instructions = instruction.toUpperCase()
    .trim().split().filter(i => i !== "");

    instructions.forEach(i => {
        if(!tokens.has(tokens)){
            if(!transactionNodes.length)
                throw new Error("Syntax Error");
            // handle assigning to previous node;
        }

        // handle association tokens FROM, FOR and TO
        if(i === "FROM"){
            // latest node must be DEBIT
            return;
        }

        if(i === "TO") {
            // latest node must be CREDIT
            return;
        }

        if(i === "FOR"){
            // associate the two nodes with a parent transaction ref
            return;
        }

        else {
            transactionNodes.push({
                completedNode: false,
                isScheduled: false,
                amount: null,
                parentTxRef: null,
                operationType: i
            })
        }
    })
}