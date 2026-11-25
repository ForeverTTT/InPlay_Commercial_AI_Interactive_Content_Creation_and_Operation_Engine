"use client";
// 登录：用户名或邮箱 + 密码
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { AuthShell, safeNext } from "@/components/auth/AuthShell";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Field";
import { auth, friendly } from "@/lib/api";
import { useIdentity } from "@/lib/identity/IdentityProvider";

function LoginForm() {
  const router = useRouter();
  const next = safeNext(useSearchParams().get("next"));
  const { user, ready, setUser } = useIdentity();
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (ready && user) router.replace(next);
  }, [ready, user, next, router]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!login.trim() || !password) return setErr("请填写账号和密码");
    setBusy(true);
    setErr(null);
    try {
      const r = await auth.login(login.trim(), password);
      setUser(r.user);
      router.replace(next);
    } catch (e2) {
      setErr(friendly(e2));
      setBusy(false);
    }
  }

  return (
    <AuthShell title="登录" subtitle="登录后可以创作故事、查看自己作品的数据"
      switchTo={{ lead: "第一次来 InPlay？", note: "注册后就能创作、发布自己的互动故事", action: "创建账号", en: "SIGN UP",
        href: `/register?next=${encodeURIComponent(next)}` }}>
      <form onSubmit={submit} className="space-y-5">
        <Field label="用户名或邮箱">
          <Input value={login} onChange={(e) => setLogin(e.target.value)} autoComplete="username" autoFocus maxLength={120} />
        </Field>
        <Field label="密码">
          <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" maxLength={64} />
        </Field>
        {err && <p className="text-sm text-ember">{err}</p>}
        <div className="flex items-center justify-between">
          <Link href="/forgot" className="text-[13px] text-teal hover:text-t1">忘记密码</Link>
          <Button type="submit" variant="solid" busy={busy} className="w-[120px]">登录</Button>
        </div>
      </form>
    </AuthShell>
  );
}

export default function LoginPage() {
  return <Suspense><LoginForm /></Suspense>;
}
