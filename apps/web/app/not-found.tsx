import Link from "next/link";

export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 fade-in">
      <span className="tag">404</span>
      <h1 className="font-serif text-2xl text-t1">找不到这个故事</h1>
      <Link href="/" className="text-sm text-t2 transition-colors hover:text-goldtext">返回大厅</Link>
    </main>
  );
}
