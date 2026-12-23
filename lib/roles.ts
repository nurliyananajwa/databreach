export type Role = "staff" | "dp_lead" | "manager";

export const ROLE_LABEL: Record<Role, string> = {
  staff: "Staff",
  dp_lead: "Compliance Officer",
  manager: "Manager",
};

/** What each role does, in one line (Users and Settings). */
export const ROLE_JOB: Record<Role, string> = {
  dp_lead: "Runs each breach: assesses it, decides who to tell, writes and sends the notices.",
  manager: "Approves the Commissioner notice and saved reports, and is warned before deadlines.",
  staff: "Reports a breach and does the tasks they are given.",
};

export type MenuItem = { href: string; label: string; roles: Role[]; inMenu?: boolean };

// One list drives the menu AND the page guards, so they cannot disagree.
// The database enforces the same rules again with RLS.
export const MENU: MenuItem[] = [
  { href: "/home", label: "Home", roles: ["staff", "dp_lead", "manager"] },
  { href: "/report", label: "Report a breach", roles: ["staff", "dp_lead", "manager"] },
  { href: "/my-reports", label: "My reports", roles: ["staff"] },
  { href: "/incidents", label: "Incidents", roles: ["dp_lead", "manager"] },
  { href: "/approvals", label: "Approvals", roles: ["manager"] },
  { href: "/inventory", label: "Data inventory", roles: ["dp_lead", "manager"] },
  { href: "/tasks", label: "Tasks", roles: ["staff", "dp_lead", "manager"] },
  { href: "/register", label: "Breach register", roles: ["dp_lead", "manager"] },
  { href: "/reports", label: "Reports", roles: ["dp_lead", "manager"] },
  { href: "/users", label: "Users", roles: ["manager"] },
  { href: "/audit", label: "Audit log", roles: ["manager"] },
  // Opened from the bell in the top bar, not from the menu.
  { href: "/notifications", label: "Notifications", roles: ["staff", "dp_lead", "manager"], inMenu: false },
  { href: "/settings", label: "Settings", roles: ["staff", "dp_lead", "manager"], inMenu: false },
];

export function menuFor(role: Role) {
  return MENU.filter((m) => m.inMenu !== false && m.roles.includes(role));
}

export function rolesFor(href: string): Role[] {
  return MENU.find((m) => m.href === href)?.roles ?? [];
}
