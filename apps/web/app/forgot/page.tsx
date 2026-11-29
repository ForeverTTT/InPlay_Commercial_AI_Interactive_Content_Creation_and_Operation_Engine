"use client";
// 找回密码：邮箱验证码 + 新密码（改完后所有设备上的登录都会失效）
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AuthShell, EMAIL_RE, passwordProblem, useCountdown } from "@/components/auth/AuthShell";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Field";
import { auth, friendly } from "@/lib/api";

export default function ForgotPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [sending, setSending] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const cd = useCountdown();

  async function sendCode() {
    if (!EMAIL_RE.test(email.trim())) return setErr("邮箱格式不正确");
    setSending(true);
    setErr(null);
    try {
      const r = await auth.sendCode(email.trim(), "reset");
      cd.start();
      if (r.dev_code) {
        setCode(r.dev_code);
        setNote(`验证码是 ${r.dev_code}，已填入下方，10 分钟内有效`);
      } else setNote("如果这个邮箱注册过，验证码已经发过去了");
    } catch (e) {
      setErr(friendly(e));
    } finally {
      setSending(false);
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!/^\d{6}$/.test(code.trim())) return setErr("请填写 6 位验证码");
    const pp = passwordProblem(password);
    if (pp) return setErr(pp);
    setBusy(true);
    setErr(null);
    try {
      await auth.reset(email.trim(), code.trim(), password);
      setDone(true);
      setTimeout(() => router.replace("/login"), 1500);
    } catch (e2) {
      setErr(friendly(e2));
      setBusy(false);
    }
  }

  return (
    <AuthShell title="重设密码" subtitle="改完后，所有设备上的登录都会失效"
      switchTo={{ lead: "想起密码了？", note: "回到登录页，用原来的密码登录", action: "返回登录", en: "SIGN IN", href: "/login" }}>
      {done ? <p className="text-sm text-moss">密码已重设，正在跳转到登录……</p> : (
        <form onSubmit={submit} className="space-y-6">
          <Field label="注册时用的邮箱">
            <div className="flex items-end gap-3">
              <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" autoFocus maxLength={120} />
              <Button type="button" size="sm" disabled={cd.left > 0} busy={sending} onClick={sendCode} className="shrink-0">
                {cd.left > 0 ? `${cd.left} 秒` : "发送验证码"}
              </Button>
            </div>
          </Field>
          <Field label="验证码" hint={note ?? undefined}>
            <Input value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric"
              autoComplete="one-time-code" className="num tracking-[0.3em]" />
          </Field>
          <Field label="新密码" hint="8–64 位，同时包含字母和数字">
            <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" maxLength={64} />
          </Field>
          {err && <p className="text-sm text-ember">{err}</p>}
          <div className="flex justify-end"><Button type="submit" variant="solid" busy={busy}>重设密码</Button></div>
        </form>
      )}
    </AuthShell>
  );
}
