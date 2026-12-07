"use client";

import { useEffect, useRef } from "react";
import { BarController, BarElement, CategoryScale, Chart, LinearScale, Tooltip } from "chart.js";

Chart.register(BarController, BarElement, CategoryScale, LinearScale, Tooltip);

/** A simple bar chart (Chart.js, as named in the proposal). The numbers are
 *  also given as a table for screen readers, so the chart is never the only copy. */
export default function BarChart({ labels, values, title, horizontal = false, height = 220, unit = "incidents" }: {
  labels: string[]; values: number[]; title: string; horizontal?: boolean; height?: number; unit?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    const css = getComputedStyle(document.documentElement);
    const accent = css.getPropertyValue("--accent").trim() || "#2e5bff";
    const muted = css.getPropertyValue("--muted").trim() || "#5d6576";
    const line = css.getPropertyValue("--line").trim() || "#e6e9ef";
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const chart = new Chart(ref.current, {
      type: "bar",
      data: { labels, datasets: [{ data: values, backgroundColor: accent, hoverBackgroundColor: "#1d44d6", borderRadius: 6, maxBarThickness: 34 }] },
      options: {
        indexAxis: horizontal ? "y" : "x",
        responsive: true, maintainAspectRatio: false,
        animation: still ? false : { duration: 700, easing: "easeOutQuart" },
        plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => `${c.parsed[horizontal ? "x" : "y"]} ${unit}` } } },
        scales: {
          [horizontal ? "x" : "y"]: { beginAtZero: true, ticks: { precision: 0, color: muted, font: { family: "Geist Variable" } }, grid: { color: line }, border: { display: false } },
          [horizontal ? "y" : "x"]: { ticks: { color: muted, font: { family: "Geist Variable" } }, grid: { display: false }, border: { display: false } },
        },
      },
    });
    return () => chart.destroy();
  }, [labels, values, horizontal, unit]);

  return (
    <figure className="rpt-chart" style={{ height }}>
      <canvas ref={ref} role="img" aria-label={`${title}: ${labels.map((l, i) => `${l} ${values[i]}`).join(", ")}`} />
      <table className="sr-only"><caption>{title}</caption><tbody>{labels.map((l, i) => <tr key={l}><th scope="row">{l}</th><td>{values[i]}</td></tr>)}</tbody></table>
    </figure>
  );
}
