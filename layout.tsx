import "./globals.css";
import type { ReactNode } from "react";
export const metadata = { title: "HSK AI Agent | HSKSwap trading agent (testnet)", description: "Autonomous trading agent for HSKSwap on HSK Chain testnet" };
export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
