"use client";
// 注册：用户名 + 邮箱验证码 + 密码
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { AuthShell, EMAIL_RE, USERNAME_RE, passwordProblem, safeNext, useCountdown } from "@/components/auth/AuthShell";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Field";
import { auth, friendly } from "@/lib/api";
import { clearLegacyGuestId, legacyGuestId } from "@/lib/identity/identity";
import { useIdentity } from "@/lib/identity/IdentityProvider";

function RegisterForm() {
  const router = useRouter();
  const next = safeNext(useSearchParams().get("next"));
  const { user, ready, setUser } = useIdentity();
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [password2, setPassword2] = useState("");
  const [busy, setBusy] = useState(false);
  const [sending, setSending] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const cd = useCountdown();

  useEffect(() => {
    if (ready && user) router.replace(next);
  }, [ready, user, next, router]);

  async function sendCode() {
    if (!EMAIL_RE.test(email.trim())) return setErr("邮箱格式不正确");
    setSending(true);
    setErr(null);
    try {
      const r = await auth.sendCode(email.trim(), "register");
      cd.start();
      if (r.dev_code) {
        setCode(r.dev_code);
        setNote("开发模式：还没有配置邮件服务，验证码已自动填入");
      } else setNote(`验证码已发送到 ${email.trim()}，10 分钟内有效`);
    } catch (e) {
      setErr(friendly(e));
    } finally {
      setSending(false);
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!USERNAME_RE.test(username.trim())) return setErr("用户名需要 3–20 个字，只能用中文、字母、数字和下划线");
    if (!EMAIL_RE.test(email.trim())) return setErr("邮箱格式不正确");
    if (!/^\d{6}$/.test(code.trim())) return setErr("请填写 6 位验证码");
    const pp = passwordProblem(password);
    if (pp) return setErr(pp);
    if (password !== password2) return setErr("两次输入的密码不一样");
    setBusy(true);
    setErr(null);
    try {
      const r = await auth.register({ username: username.trim(), email: email.trim(), code: code.trim(), password,
        claim_guest_id: legacyGuestId() });
      clearLegacyGuestId();
      setUser(r.user);
      router.replace(next);
    } catch (e2) {
      setErr(friendly(e2));
      setBusy(false);
    }
  }

  return (
    <AuthShell title="注册" subtitle="用邮箱验证码注册，之后用用户名或邮箱登录"
      footer={<>已经有账号？<Link href={`/login?next=${encodeURIComponent(next)}`} className="text-goldtext hover:text-goldhi">登录</Link></>}>
      <form onSubmit={submit} className="space-y-6">
        <Field label="用户名" hint="3–20 个字：中文、字母、数字、下划线">
          <Input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" autoFocus maxLength={20} />
        </Field>
        <Field label="邮箱">
          <div className="flex items-end gap-3">
            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" maxLength={120} />
            <Button type="button" size="sm" disabled={cd.left > 0} busy={sending} onClick={sendCode} className="shrink-0">
              {cd.left > 0 ? `${cd.left} 秒` : "发送验证码"}
            </Button>
          </div>
        </Field>
        <Field label="验证码" hint={note ?? undefined}>
          <Input value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric"
            autoComplete="one-time-code" className="num tracking-[0.3em]" />
        </Field>
        <Field label="密码" hint="8–64 位，同时包含字母和数字">
          <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" maxLength={64} />
        </Field>
        <Field label="确认密码">
          <Input type="password" value={password2} onChange={(e) => setPassword2(e.target.value)} autoComplete="new-password" maxLength={64} />
        </Field>
        {err && <p className="text-sm text-ember">{err}</p>}
        <div className="flex justify-end">
          <Button type="submit" variant="solid" busy={busy}>注册并登录</Button>
        </div>
      </form>
    </AuthShell>
  );
}

export default function RegisterPage() {
  return <Suspense><RegisterForm /></Suspense>;
}
