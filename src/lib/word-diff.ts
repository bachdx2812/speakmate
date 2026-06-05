// LCS-based word diff between two strings.
// Returns tokens tagged as 'equal' | 'added' | 'removed'.

export type DiffOp = "equal" | "added" | "removed";

export interface DiffToken {
  word: string;
  op: DiffOp;
}

function tokenize(text: string): string[] {
  return text.trim().split(/\s+/).filter(Boolean);
}

// Build LCS lengths table
function buildLcs(a: string[], b: string[]): number[][] {
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () =>
    new Array<number>(n + 1).fill(0)
  );
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      if (a[i - 1].toLowerCase() === b[j - 1].toLowerCase()) {
        dp[i][j] = dp[i - 1][j - 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i - 1][j], dp[i][j - 1]);
      }
    }
  }
  return dp;
}

// Backtrack to produce diff tokens
function backtrack(
  dp: number[][],
  a: string[],
  b: string[],
  i: number,
  j: number,
  result: DiffToken[]
): void {
  if (i === 0 && j === 0) return;
  if (i === 0) {
    backtrack(dp, a, b, i, j - 1, result);
    result.push({ word: b[j - 1], op: "added" });
  } else if (j === 0) {
    backtrack(dp, a, b, i - 1, j, result);
    result.push({ word: a[i - 1], op: "removed" });
  } else if (a[i - 1].toLowerCase() === b[j - 1].toLowerCase()) {
    backtrack(dp, a, b, i - 1, j - 1, result);
    result.push({ word: b[j - 1], op: "equal" });
  } else if (dp[i - 1][j] >= dp[i][j - 1]) {
    backtrack(dp, a, b, i - 1, j, result);
    result.push({ word: a[i - 1], op: "removed" });
  } else {
    backtrack(dp, a, b, i, j - 1, result);
    result.push({ word: b[j - 1], op: "added" });
  }
}

// Main export: diff original transcript against corrected text.
// "added" means the word appears in corrected but not original (improvement).
// "removed" means the word was in original but dropped in corrected.
export function diffWords(original: string, corrected: string): DiffToken[] {
  const a = tokenize(original);
  const b = tokenize(corrected);
  if (a.length === 0 && b.length === 0) return [];
  const dp = buildLcs(a, b);
  const result: DiffToken[] = [];
  backtrack(dp, a, b, a.length, b.length, result);
  return result;
}
