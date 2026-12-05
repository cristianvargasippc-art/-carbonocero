"use client";

import { FlowProvider } from "@/components/flow/FlowProvider";
import { Shell } from "@/components/flow/Shell";

export default function FlowLayout({ children }: { children: React.ReactNode }) {
  return (
    <FlowProvider>
      <Shell>{children}</Shell>
    </FlowProvider>
  );
}
