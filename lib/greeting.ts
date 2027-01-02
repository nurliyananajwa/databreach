const hour = new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: "Asia/Kuala_Lumpur" });

/** "Good morning", by the time in Kuala Lumpur. */
export function greeting(now: number) {
  const h = Number(hour.format(now)) % 24;
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}
