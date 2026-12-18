// Counts are compliance data, not decorative animation. Display the exact
// value immediately so the dashboard never briefly suggests a false zero.
export default function CountUp({ value }: { value: number; ms?: number }) {
  return <span>{value.toLocaleString("en-MY")}</span>;
}
