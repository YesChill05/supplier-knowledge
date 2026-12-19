import "./globals.css";
export const metadata = { title: "途笺 · 供应商知识库" };
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
