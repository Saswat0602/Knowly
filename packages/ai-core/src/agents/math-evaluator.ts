/**
 * Safe recursive-descent arithmetic expression evaluator supporting:
 * +, -, *, /, %, ^, unary +/-, decimals, and parentheses.
 * Never evaluates arbitrary JavaScript strings.
 */
class ExpressionParser {
  private pos = 0;

  constructor(private readonly input: string) {}

  parse(): number {
    const value = this.parseExpression();
    this.skipWhitespace();
    if (this.pos < this.input.length) {
      throw new Error(`Unexpected token "${this.input.charAt(this.pos)}" at position ${this.pos}`);
    }
    if (!Number.isFinite(value)) {
      throw new Error('Result is not a finite number');
    }
    return Number(value.toFixed(8));
  }

  private skipWhitespace(): void {
    while (this.pos < this.input.length && /\s/.test(this.input.charAt(this.pos))) {
      this.pos += 1;
    }
  }

  private peek(): string {
    this.skipWhitespace();
    return this.input.charAt(this.pos);
  }

  private parseExpression(): number {
    let left = this.parseTerm();
    while (true) {
      const op = this.peek();
      if (op === '+' || op === '-') {
        this.pos += 1;
        const right = this.parseTerm();
        left = op === '+' ? left + right : left - right;
      } else {
        break;
      }
    }
    return left;
  }

  private parseTerm(): number {
    let left = this.parsePower();
    while (true) {
      const op = this.peek();
      if (op === '*' || op === '/' || op === '%') {
        this.pos += 1;
        const right = this.parsePower();
        if ((op === '/' || op === '%') && right === 0) {
          throw new Error('Division by zero');
        }
        if (op === '*') left *= right;
        else if (op === '/') left /= right;
        else left %= right;
      } else {
        break;
      }
    }
    return left;
  }

  private parsePower(): number {
    const base = this.parseUnary();
    if (this.peek() === '^') {
      this.pos += 1;
      const exponent = this.parsePower();
      return Math.pow(base, exponent);
    }
    return base;
  }

  private parseUnary(): number {
    const op = this.peek();
    if (op === '+') {
      this.pos += 1;
      return this.parseUnary();
    }
    if (op === '-') {
      this.pos += 1;
      return -this.parseUnary();
    }
    return this.parsePrimary();
  }

  private parsePrimary(): number {
    const ch = this.peek();
    if (ch === '(') {
      this.pos += 1;
      const inner = this.parseExpression();
      if (this.peek() !== ')') {
        throw new Error('Missing closing parenthesis');
      }
      this.pos += 1;
      return inner;
    }
    return this.parseNumber();
  }

  private parseNumber(): number {
    this.skipWhitespace();
    const start = this.pos;
    let seenDot = false;

    while (this.pos < this.input.length) {
      const ch = this.input.charAt(this.pos);
      if (ch >= '0' && ch <= '9') {
        this.pos += 1;
      } else if (ch === '.' && !seenDot) {
        seenDot = true;
        this.pos += 1;
      } else {
        break;
      }
    }

    if (this.pos === start) {
      throw new Error(`Expected number at position ${this.pos}`);
    }

    const raw = this.input.slice(start, this.pos);
    const num = Number(raw);
    if (Number.isNaN(num)) {
      throw new Error(`Invalid numeric literal "${raw}"`);
    }
    return num;
  }
}

export function evaluateMathExpression(rawExpression: string): number {
  const cleaned = rawExpression.replace(/,/g, '').trim();
  if (!cleaned || cleaned.length > 250) {
    throw new Error('Expression must be between 1 and 250 characters');
  }
  if (!/^[0-9+\-*/%^().\s]+$/.test(cleaned)) {
    throw new Error('Expression contains unsupported characters');
  }
  return new ExpressionParser(cleaned).parse();
}

