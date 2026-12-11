import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'EnterpriseX | Integrated ERP & Agentic Command Center',
  description: 'Finance, Procurement, Inventory, Sales & AI Copilot ERP'
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased selection:bg-indigo-500/40 selection:text-white">
        {children}
      </body>
    </html>
  );
}
