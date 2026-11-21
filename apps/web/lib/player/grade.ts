// 填写题的本地判分（ToB 技术设计 7.2）：判分在浏览器里完成，只上报"是否答对 + 命中的要点"，不上报玩家原文。
import type { AnswerRule } from "../types";

const PUNCT: Record<string, string> = { "，": ",", "。": ".", "；": ";", "：": ":", "！": "!", "？": "?", "（": "(", "）": ")", "、": "," };

/** 去空白、全角半角统一、标点统一、转小写 */
export function normalize(s: string): string {
  return Array.from((s ?? "").normalize("NFKC"))
    .filter((ch) => !/\s/.test(ch))
    .map((ch) => PUNCT[ch] ?? ch)
    .join("")
    .toLowerCase();
}

export function grade(text: string, rule: AnswerRule): { passed: boolean; hits: string[] } {
  const t = normalize(text);
  if (!t) return { passed: false, hits: [] };
  if (rule.match === "exact") return { passed: !!rule.exact && t === normalize(rule.exact), hits: [] };
  const groups = (rule.must_include ?? []).filter((g) => g.length);
  const hits = groups.map((g) => g.find((w) => w && t.includes(normalize(w)))).filter((w): w is string => !!w);
  const bad = (rule.must_not ?? []).some((w) => w && t.includes(normalize(w)));
  return { passed: groups.length > 0 && hits.length === groups.length && !bad, hits };
}
