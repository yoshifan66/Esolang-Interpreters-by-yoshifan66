class aelmbyf66tpnoweuom {
    constructor(options = {}) {
        this.vars = {};
        this.lists = {};
        this.functions = {};
        this.output = "";
        this.input = options.input ?? "";
        this.inputPosition = 0;
        this.stopped = false;
        this.maxSteps = options.maxSteps ?? 1000000;
        this.steps = 0;
    }

    print(value) {
        this.output += String(value);
        if (typeof this.onPrint === "function") {
            this.onPrint(String(value));
        }
    }

    error(message) {
        throw new Error("Error: " + message);
    }

    findEnd(code, start, open, close) {
        let depth = 1;
        let quote = null;
        let comment = false;

        for (let i = start + 1; i < code.length; i++) {
            const c = code[i];

            if (comment) {
                if (c === "\\") comment = false;
                continue;
            }

            if (quote !== null) {
                if (c === "\\" && i + 1 < code.length) {
                    i++;
                    continue;
                }
                if (c === quote) quote = null;
                continue;
            }

            if (c === "/") {
                comment = true;
                continue;
            }

            if (c === '"' || c === "'") {
                if (open === close && c === open) return i;
                quote = c;
                continue;
            }

            if (c === open) depth++;
            if (c === close) depth--;

            if (depth === 0) return i;
        }

        this.error("Unclosed block: " + open);
    }

    resolve(text) {
        text = String(text).trim();

        text = text.replace(/([a-zA-Z_]\w*)<>/g, (m, name) => {
            return this.lists[name]?.length ?? 0;
        });

        text = text.replace(/([a-zA-Z_]\w*)<([^<>]+)>/g, (m, name, index) => {
            const list = this.lists[name];
            if (!list) this.error("Unknown list: " + name);

            const i = Number(this.resolve(index));
            return JSON.stringify(list[i] ?? 0);
        });

        text = text.replace(/:([a-zA-Z_]\w*):/g, (m, name) => {
            if (!(name in this.vars)) this.error("Unknown variable: " + name);
            return JSON.stringify(this.vars[name]);
        });

        text = text.replace(/@Put In|@Entered/g, () => {
            const remaining = this.input.slice(this.inputPosition);
            this.inputPosition = this.input.length;
            return JSON.stringify(remaining);
        });

        return text;
    }

    evaluate(expression) {
        expression = this.resolve(expression);

        expression = expression
            .replace(/===/g, "==")
            .replace(/=-=/g, "!=")
            .replace(/=<=/g, "<=")
            .replace(/=>=/g, ">=")
            .replace(/<<</g, "<")
            .replace(/>>>/g, ">")
            .replace(/\band\b/g, "&&")
            .replace(/\bor\b/g, "||")
            .replace(/\bnot\b/g, "!");

        expression = expression.replace(/\.\./g, "+");

        try {
            return Function('"use strict"; return (' + expression + ')')();
        } catch {
            return expression;
        }
    }

    interpolate(str) {
        str = str.replace(/ts\[([^\]]*)\]/g, (match, expression) => {
            return String(this.evaluate(expression));
        });

        str = str.replace(/\*([^*]+)\*/g, (match, expression) => {
            return this.evaluate(expression);
        });

        return str;
    }

    executeBlock(code) {
        this.execute(code);
    }

    removeComments(code) {
        let result = "";
        let quote = null;

        for (let i = 0; i < code.length; i++) {
            const c = code[i];

            if (quote !== null) {
                result += c;

                if (c === "\\" && i + 1 < code.length) {
                    result += code[++i];
                    continue;
                }

                if (c === quote) quote = null;
                continue;
            }

            if (c === '"' || c === "'") {
                quote = c;
                result += c;
                continue;
            }

            if (c === "/") {
                const end = code.indexOf("\\", i + 1);

                if (end === -1) this.error("Unclosed comment.");

                const comment = code.slice(i, end + 1);
                result += comment.replace(/[^\n]/g, "");
                i = end;
                continue;
            }

            result += c;
        }

        return result;
    }

    execute(code) {
        let i = 0;

        while (i < code.length && !this.stopped) {
            if (++this.steps > this.maxSteps) {
                this.error('Error: Step-limit reached. The program was terminated.\n');
                this.stopped = true;
                break;
            }

            if (/\s/.test(code[i])) {
                i++;
                continue;
            }

            // Comments
            if (code[i] === "/") {
                const end = code.indexOf("\\", i + 1);
                if (end === -1) this.error("Unclosed comment.");
                i = end + 1;
                continue;
            }

            // End program
            if (code[i] === "|") {
                this.stopped = true;
                break;
            }

            // String output
            if (code[i] === '"' || code[i] === "'") {
                const quote = code[i];

                // Check if there are two "s or not
                const lineBreak = code[i + 1] === quote;

                const start = i + (lineBreak ? 2 : 1);
                const marker = quote.repeat(lineBreak ? 2 : 1);

                const end = code.indexOf(marker, start);

                if (end === -1) {
                    this.error("Unclosed string.");
                }

                let value = code.slice(start, end);
                value = this.interpolate(value);

                if (quote === "'") {
                    value = [...value].reverse().join("");
                }

                this.print(value + (lineBreak ? "\n" : ""));

                i = end + marker.length;
                continue;
            }

            // Variable declaration
            if (code.startsWith("_:", i)) {
                const match = code.slice(i).match(/^_:([a-zA-Z_]\w*):~/);
                if (match) {
                    const name = match[1];
                    i += match[0].length;

                    const end = this.statementEnd(code, i);
                    this.vars[name] = this.evaluate(code.slice(i, end));
                    i = end;
                    continue;
                }
            }

            // List declaration
            if (code[i] === "`") {
                const match = code.slice(i).match(/^`([a-zA-Z_]\w*)´\s*</);
                if (match) {
                    const name = match[1];
                    i += match[0].length;

                    const end = code.indexOf(">", i);
                    if (end === -1) this.error("Unclosed list declaration.");

                    const values = code.slice(i, end);
                    this.lists[name] = values.trim()
                        ? values.split(",").map(v => this.evaluate(v))
                        : [];

                    i = end + 1;
                    continue;
                }
            }

            // Clear list
            if (code[i] === "&") {
                const match = code.slice(i).match(/^&([a-zA-Z_]\w*)&/);
                if (match) {
                    this.lists[match[1]] = [];
                    i += match[0].length;
                    continue;
                }
            }

            // Remove list item
            if (code[i] === "$" && code[i + 1] !== "$") {
                const match = code.slice(i).match(/^\$([a-zA-Z_]\w*)<([^>]+)>/);
                if (match) {
                    const list = this.lists[match[1]];
                    if (!list) this.error("Unknown list: " + match[1]);

                    list.splice(Number(this.evaluate(match[2])), 1);
                    i += match[0].length;
                    continue;
                }
            }

            // Append to list
            if (code.startsWith("$$", i)) {
                const match = code.slice(i).match(/^\$\$([a-zA-Z_]\w*)\s+/);
                if (match) {
                    const name = match[1];
                    const end = this.statementEnd(code, i + match[0].length);

                    if (!this.lists[name]) this.lists[name] = [];

                    this.lists[name].push(
                        this.evaluate(code.slice(i + match[0].length, end))
                    );

                    i = end;
                    continue;
                }
            }

            // Set variable
            if (code.startsWith("!:", i)) {
                const match = code.slice(i).match(/^!:([a-zA-Z_]\w*):\s*/);
                if (match) {
                    const name = match[1];
                    const end = this.statementEnd(code, i + match[0].length);

                    this.vars[name] = this.evaluate(
                        code.slice(i + match[0].length, end)
                    );

                    i = end;
                    continue;
                }
            }

            // Special @PutIn typo
            const typo = code.slice(i).match(/^@(?:PutIn|Putin|putin|putIn)\b/);
            if (typo) {
                this.print("похоже, они забыли пробел");
                i += typo[0].length;
                continue;
            }

            // when
            if (code.startsWith("when", i) && /\s/.test(code[i + 4] || "")) {
                const parsed = this.readCondition(code, i + 4);
                const result = !!this.evaluate(parsed.condition);

                if (result) this.executeBlock(parsed.yes);
                else if (parsed.no !== null) this.executeBlock(parsed.no);

                i = parsed.end;
                continue;
            }

            // Repetition
            if (code.startsWith("^Pneumoultramicroscopicsilicovolcanoconiosis", i)) {
                const keyword = "^Pneumoultramicroscopicsilicovolcanoconiosis";
                const start = i + keyword.length;

                // Find position of the opening bracket
                const open = code.indexOf("[", start);

                if (open === -1) {
                    this.error("Missing [ after Pneumoultramicroscopicsilicovolcanoconiosis.");
                }
    
                // Read loop count
                const countExpression = code.slice(start, open).trim();
                const count = Number(this.evaluate(countExpression));

                if (!Number.isInteger(count) || count < 0) {
                    this.error("Invalid repetition count: " + countExpression);
                }

                // Find Block
                const end = this.findEnd(code, open, "[", "]");
                const body = code.slice(open + 1, end);

                // Execute block
                for (let n = 0; n < count && !this.stopped; n++) {
                    this.executeBlock(body);
                }

                i = end + 1;
                continue;
            }

            // Infinite repetition
            if (code.startsWith("^floccinaucinihilipilification", i)) {
                const start = i + "^floccinaucinihilipilification".length;
                const open = code.indexOf("[", start);

                if (open === -1) {
                    this.error("Missing [ after floccinaucinihilipilification.");
                }

                const end = this.findEnd(code, open, "[", "]");
                const body = code.slice(open + 1, end);

                while (!this.stopped) {
                    this.executeBlock(body);
                }

                i = end + 1;
                continue;
            }

            // Conditional loop
            if (code.startsWith("^superfragicalisticexpialidocious", i)) {
                const start = i + "^superfragicalisticexpialidocious".length;
                const parsed = this.readCondition(code, start);
                
                while (this.evaluate(parsed.condition) && !this.stopped) {
                    if (++this.steps > this.maxSteps) {
                        this.warning("Step-limit reached. The program was terminated.");
                        this.stopped = true;
                        break;
                    }
                    this.executeBlock(parsed.yes);
                }

                i = parsed.end;
                continue;
            }

            // Split
            if (code.startsWith("seperate[", i)) {
                const open = i + "seperate".length;
                const close = this.findEnd(code, open, "[", "]");
                const separator = code.slice(open + 1, close);

                let p = close + 1;
                while (/\s/.test(code[p] || "")) p++;

                if (code[p] !== "(") this.error("Expected ( after seperate[].");

                const inputEnd = this.findEnd(code, p, "(", ")");
                const value = code.slice(p + 1, inputEnd);

                p = inputEnd + 1;
                while (/\s/.test(code[p] || "")) p++;

                if (code[p] !== "{") this.error("Expected { after seperate input.");

                const listEnd = this.findEnd(code, p, "{", "}");
                const listName = code.slice(p + 1, listEnd).trim();

                this.lists[listName] = this.evaluate(value)
                    .toString()
                    .split(separator);

                i = listEnd + 1;
                continue;
            }

            // Unicode conversion
            if (code.startsWith("uni[", i)) {
                const end = this.findEnd(code, i + 3, "[", "]");
                const value = this.evaluate(code.slice(i + 4, end)).toString();
                this.print([...value].map(c => c.codePointAt(0)).join(" "));
                i = end + 1;
                continue;
            }

            if (code.startsWith("inu[", i)) {
                const end = this.findEnd(code, i + 3, "[", "]");
                const value = this.evaluate(code.slice(i + 4, end));

                const chars = String(value).trim().split(/\s+/);
                this.print(chars.map(n => String.fromCodePoint(Number(n))).join(""));
                i = end + 1;
                continue;
            }

            // Function declaration
            if (code[i] === "€") {
                const match = code.slice(i).match(/^€([a-zA-Z_]\w*)\s*\[/);
                if (match) {
                    const name = match[1];
                    const open = i + match[0].length - 1;
                    const close = this.findEnd(code, open, "[", "]");
                    const parameter = code.slice(open + 1, close)
                        .replace(/;/g, "").trim();

                    let p = close + 1;
                    while (/\s/.test(code[p] || "")) p++;

                    if (code[p] !== "(") this.error("Expected function body.");

                    const end = this.findEnd(code, p, "(", ")");
                    this.functions[name] = {
                        parameter,
                        body: code.slice(p + 1, end)
                    };

                    i = end + 1;
                    continue;
                }
            }

            // Function call
            const call = code.slice(i).match(/^([a-zA-Z_]\w*)\[([^\]]*)\]/);
            if (call && this.functions[call[1]]) {
                const fn = this.functions[call[1]];
                const old = this.vars[fn.parameter];

                this.vars[fn.parameter] = this.evaluate(call[2]);
                this.executeBlock(fn.body);

                if (old === undefined) delete this.vars[fn.parameter];
                else this.vars[fn.parameter] = old;

                i += call[0].length;
                continue;
            }

            i++;
        }
    }

    statementEnd(code, start) {
        let quote = null;
        let depth = 0;

        for (let i = start; i < code.length; i++) {
            const c = code[i];

            if (!quote && c === "/") {
                const end = code.indexOf("\\", i + 1);
                if (end === -1) this.error("Unclosed comment.");
                i = end;
                continue;
            }

            if (quote) {
                if (c === "\\" && i + 1 < code.length) {
                    i++;
                    continue;
                }
                if (c === quote) quote = null;
                continue;
            }

            if (c === '"' || c === "'") {
                quote = c;
                continue;
            }

            if (c === "(" || c === "[" || c === "<") depth++;
            if (c === ")" || c === "]" || c === ">") depth--;

            if (depth <= 0 && (c === "\n" || c === ";" || c === "}")) {
                return i;
            }
        }

        return code.length;
    }

    readCondition(code, start) {
        let p = start;
        while (/\s/.test(code[p] || "")) p++;

        if (code[p] !== "[") this.error("Expected [ for condition.");

        const conditionEnd = this.findEnd(code, p, "[", "]");
        const condition = code.slice(p + 1, conditionEnd);

        p = conditionEnd + 1;
        while (/\s/.test(code[p] || "")) p++;

        if (code[p] !== "(") this.error("Expected ( for true block.");

        const yesEnd = this.findEnd(code, p, "(", ")");
        const yes = code.slice(p + 1, yesEnd);

        p = yesEnd + 1;
        while (/\s/.test(code[p] || "")) p++;

        let no = null;

        if (code[p] === "{") {
            const noEnd = this.findEnd(code, p, "{", "}");
            no = code.slice(p + 1, noEnd);
            p = noEnd + 1;
        }

        return { condition, yes, no, end: p };
    }

    run(code, input = undefined) {
        this.output = "";
        this.errors = [];
        this.stopped = false;
        this.steps = 0;

        if (input !== undefined) {
            this.input = String(input);
            this.inputPosition = 0;
        }
        
        code = this.removeComments(String(code));
        this.execute(code);

        return {
            output: this.output,
            errors: this.errors
        };
    }
}

export default {
    name: "an esolang made by yoshifan66 that probably no one will ever use or mention",

    run(code, input = "") {
        const interpreter = new aelmbyf66tpnoweuom({
            input: String(input),
            maxSteps: 1000000
        });

        return interpreter.run(code, String(input));
    }
};
