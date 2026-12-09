export class GameError extends Error {
    constructor(code) { super(code); this.code = code; }
}
export function requireThat(condition, code) {
    if (!condition) throw new GameError(code);
}
