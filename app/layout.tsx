import "./styles.css";
export const metadata = {
  title: "My Vocabulary",
  description: "Your personal English vocabulary and review schedule",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
