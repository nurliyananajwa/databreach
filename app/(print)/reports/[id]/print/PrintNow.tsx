"use client";

import { useEffect } from "react";

/** Opens the print dialog once the page is ready ("Save as PDF" is a choice there). */
export default function PrintNow() {
  useEffect(() => {
    const t = setTimeout(() => window.print(), 600);
    return () => clearTimeout(t);
  }, []);
  return <button type="button" className="prt-btn" onClick={() => window.print()}>Print or save as PDF</button>;
}
