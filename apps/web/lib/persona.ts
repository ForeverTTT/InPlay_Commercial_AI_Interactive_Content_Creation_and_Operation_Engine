// 角色身份行：读外貌描述开头的身份头“男｜26 岁｜中国人，东亚面孔。”（和引擎 systems/common.py 的规则一致）。
// 角色卡上显示成“男 · 26 岁 · 中国人 · 学长”，作者一眼能看出头像对不对。没有身份头时只显示身份，不猜。
const HEAD = /^\s*([男女]性?|其他)\s*[｜|]\s*([^｜|]{1,12}?)\s*[｜|]\s*/;

export type Persona = { gender: string; age: string; ethnicity: string };

export function personaOf(appearance: string | null | undefined): Persona | null {
  const text = (appearance ?? "").trim();
  const m = HEAD.exec(text);
  if (!m) return null;
  const tail = text.slice(m[0].length);
  const end = tail.search(/[。；;，,]/);
  const ethnicity = (end >= 0 && end <= 30 ? tail.slice(0, end) : tail.slice(0, 30)).trim();
  return { gender: m[1].replace("性", ""), age: m[2].trim(), ethnicity };
}

/** “男 · 26 岁 · 中国人 · 学长”；没有身份头时只有身份 */
export function personaLine(appearance: string | null | undefined, role: string): string {
  const p = personaOf(appearance);
  return [p?.gender, p?.age, p?.ethnicity, role].filter(Boolean).join(" · ");
}
