"use client";

import { useEffect, useRef } from "react";
import { BarController, BarElement, CategoryScale, Chart, LinearScale, Tooltip } from "chart.js";

Chart.register(BarController, BarElement, CategoryScale, LinearScale, Tooltip);

// Multiline category ticks keep the full breach-type labels readable on a
// narrow chart. The original labels still drive data, tooltips and the table.
function wrapLabel(label: string, limit = 17): string[] {
  const lines: string[] = [];
  for (const word of label.split(/\s+/)) {
    const last = lines[lines.length - 1];
    if (last && last.length + word.length + 1 <= limit) lines[lines.length - 1] += " " + word;
    else lines.push(word);
  }
  return lines;
}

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
      data: { labels, datasets: [{
        data: values,
        // Cobalt fading to periwinkle along each bar, like the header.
        backgroundColor: (c) => {
          const a = c.chart.chartArea;
          if (!a) return accent;
          const g = horizontal ? c.chart.ctx.createLinearGradient(a.left, 0, a.right, 0) : c.chart.ctx.createLinearGradient(0, a.bottom, 0, a.top);
          g.addColorStop(0, accent); g.addColorStop(1, "#8fb0ff");
          return g;
        },
        hoverBackgroundColor: "#1f55e6", borderRadius: 999, borderSkipped: false, maxBarThickness: 26,
      }] },
      options: {
        indexAxis: horizontal ? "y" : "x",
        responsive: true, maintainAspectRatio: false,
        animation: still ? false : { duration: 700, easing: "easeOutQuart" },
        plugins: { legend: { display: false }, tooltip: {
          backgroundColor: "#0a0d12e6", padding: 10, cornerRadius: 10, displayColors: false,
          titleFont: { family: "Manrope Variable", weight: 600 }, bodyFont: { family: "Manrope Variable" },
          callbacks: { label: (c) => `${c.parsed[horizontal ? "x" : "y"]} ${unit}` } } },
        scales: {
          [horizontal ? "x" : "y"]: { beginAtZero: true, ticks: { precision: 0, color: muted, font: { family: "Manrope Variable" } }, grid: { color: line + "99" }, border: { display: false, dash: [3, 4] } },
          [horizontal ? "y" : "x"]: {
            ticks: { color: muted, font: { family: "Manrope Variable", size: 12 },
              ...(horizontal ? { autoSkip: false, callback: (value) => wrapLabel(labels[Number(value)] ?? String(value)) } : {}) },
            grid: { display: false }, border: { display: false },
          },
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
