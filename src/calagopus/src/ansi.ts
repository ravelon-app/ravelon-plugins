/**
 * Console lines with their terminal colours, as styled runs of text. Only
 * SGR sequences (`ESC [ … m`) style text; every other escape sequence and
 * control character is dropped. The 16 basic colours map to the theme's
 * tones, so a line reads in every Ravelon theme; 256-colour and true-colour
 * codes keep their colour.
 */

export interface Run {
  text: string;
  color?: string;
  background?: string;
  bold?: boolean;
  dim?: boolean;
  italic?: boolean;
  underline?: boolean;
}

const BASIC = ["var(--fg-dim)", "var(--err)", "var(--ok)", "var(--warn)", "var(--info)", "var(--accent)", "var(--info)", "var(--fg)"];

function color256(index: number): string | undefined {
  if (index < 0 || index > 255) return undefined;
  if (index < 16) return BASIC[index % 8];
  if (index >= 232) {
    const level = 8 + (index - 232) * 10;
    return `rgb(${level}, ${level}, ${level})`;
  }
  const value = index - 16;
  const scale = [0, 95, 135, 175, 215, 255];
  return `rgb(${scale[Math.floor(value / 36)]}, ${scale[Math.floor(value / 6) % 6]}, ${scale[value % 6]})`;
}

// biome-ignore lint/suspicious/noControlCharactersInRegex: escape sequences are the input
const SEQUENCE = /\u001b\[([0-9;?]*)([A-Za-z])|\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)|\u001b[@-Z\\-_]/g;
// biome-ignore lint/suspicious/noControlCharactersInRegex: dropping control characters is the point
const CONTROL = /[\u0000-\u0008\u000b-\u001f\u007f]/g;

/** A line split into styled runs. */
export function parseAnsi(line: string): Run[] {
  const runs: Run[] = [];
  let style: Omit<Run, "text"> = {};
  let last = 0;
  const push = (text: string) => {
    const clean = text.replace(CONTROL, "");
    if (clean) runs.push({ text: clean, ...style });
  };
  for (const match of line.matchAll(SEQUENCE)) {
    push(line.slice(last, match.index));
    last = (match.index ?? 0) + match[0].length;
    if (match[2] !== "m") continue;
    const codes = (match[1] || "0").split(";").map((code) => Number(code || 0));
    for (let index = 0; index < codes.length; index += 1) {
      const code = codes[index];
      if (code === 0) style = {};
      else if (code === 1) style = { ...style, bold: true };
      else if (code === 2) style = { ...style, dim: true };
      else if (code === 3) style = { ...style, italic: true };
      else if (code === 4) style = { ...style, underline: true };
      else if (code === 22) style = { ...style, bold: false, dim: false };
      else if (code === 23) style = { ...style, italic: false };
      else if (code === 24) style = { ...style, underline: false };
      else if (code >= 30 && code <= 37) style = { ...style, color: BASIC[code - 30] };
      else if (code >= 90 && code <= 97) style = { ...style, color: BASIC[code - 90], bold: true };
      else if (code === 39) style = { ...style, color: undefined };
      else if (code >= 40 && code <= 47) style = { ...style, background: BASIC[code - 40] };
      else if (code >= 100 && code <= 107) style = { ...style, background: BASIC[code - 100] };
      else if (code === 49) style = { ...style, background: undefined };
      else if ((code === 38 || code === 48) && codes[index + 1] === 5) {
        const value = color256(codes[index + 2]);
        style = code === 38 ? { ...style, color: value } : { ...style, background: value };
        index += 2;
      } else if ((code === 38 || code === 48) && codes[index + 1] === 2) {
        const [r, g, b] = codes.slice(index + 2, index + 5).map((part) => Math.max(0, Math.min(255, part || 0)));
        const value = `rgb(${r}, ${g}, ${b})`;
        style = code === 38 ? { ...style, color: value } : { ...style, background: value };
        index += 4;
      }
    }
  }
  push(line.slice(last));
  return runs;
}

/** The line without any styling, for copying and search. */
export function plainText(line: string): string {
  return parseAnsi(line)
    .map((run) => run.text)
    .join("");
}
