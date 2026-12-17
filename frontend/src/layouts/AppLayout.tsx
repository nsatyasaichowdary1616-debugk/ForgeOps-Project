import { useEffect, useState } from "react";
import {
  Activity,
  Bot,
  CheckSquare,
  ChevronRight,
  Cpu,
  FileText,
  GitBranch,
  Inbox,
  LayoutDashboard,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  ScrollText,
  Settings,
  ShieldCheck,
  Wrench,
  X,
} from "lucide-react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";

const NAV_GROUPS = [
  {
    group: "Operations",
    items: [
      { to: "/", label: "Command Center", icon: LayoutDashboard, end: true },
      { to: "/requests", label: "Requests", icon: Inbox },
    ],
  },
  {
    group: "Orchestration",
    items: [
      { to: "/workflows", label: "Workflows", icon: GitBranch },
      { to: "/agents", label: "AI Agents", icon: Bot },
      { to: "/approvals", label: "Approvals", icon: CheckSquare },
    ],
  },
  {
    group: "Intelligence",
    items: [
      { to: "/knowledge", label: "Knowledge Center", icon: FileText },
      { to: "/integrations", label: "Integrations", icon: Wrench },
    ],
  },
  {
    group: "Governance",
    items: [
      { to: "/observability", label: "Observability", icon: Activity },
      { to: "/audit-logs", label: "Audit Logs", icon: ScrollText },
      { to: "/settings", label: "Settings", icon: Settings },
    ],
  },
];

const FLAT_NAV = NAV_GROUPS.flatMap((g) => g.items);

export function AppLayout() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem("forgeops_sidebar_collapsed") === "true";
    } catch {
      return false;
    }
  });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);

  const toggleCollapsed = () => {
    const next = !collapsed;
    setCollapsed(next);
    try {
      localStorage.setItem("forgeops_sidebar_collapsed", String(next));
    } catch {
      // ignore storage failure
    }
  };

  const activeItem =
    FLAT_NAV.find((item) =>
      item.end ? location.pathname === item.to : location.pathname.startsWith(item.to)
    ) || FLAT_NAV[0];

  return (
    <div className="flex min-h-screen bg-[#060911] text-slate-100">
      {/* Desktop Collapsible Sidebar */}
      <aside
        className={`hidden shrink-0 flex-col border-r border-white/[0.06] bg-[#05070E]/95 backdrop-blur-xl transition-all duration-200 lg:flex ${
          collapsed ? "w-[74px]" : "w-64"
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-white/[0.06] px-4">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-blue-500/35 bg-gradient-to-br from-blue-500/20 to-violet-500/20 text-blue-300 shadow-glowBlue">
              <Cpu className="h-4 w-4" />
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold tracking-wider text-slate-50">
                  FORGEOPS
                </div>
                <div className="truncate font-mono text-[10px] uppercase tracking-wider text-violet-300/80">
                  Agentic Control
                </div>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={toggleCollapsed}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-white/[0.06] hover:text-slate-200"
          >
            {collapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )}
          </button>
        </div>

        <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
          {NAV_GROUPS.map((grp) => (
            <div key={grp.group}>
              {!collapsed && (
                <p className="mb-1.5 px-3 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">
                  {grp.group}
                </p>
              )}
              <div className="space-y-1">
                {grp.items.map(({ to, label, icon: Icon, end }) => (
                  <NavLink
                    key={to}
                    to={to}
                    end={end}
                    title={collapsed ? label : undefined}
                    className={({ isActive }) =>
                      `group relative flex items-center gap-3 rounded-xl px-3 py-2 text-[13px] font-medium transition-all duration-150 ${
                        collapsed ? "justify-center px-0" : ""
                      } ${
                        isActive
                          ? "border border-blue-500/30 bg-gradient-to-r from-blue-500/15 to-violet-500/10 text-blue-200 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.06)]"
                          : "border border-transparent text-slate-400 hover:bg-white/[0.04] hover:text-slate-100"
                      }`
                    }
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    {!collapsed && <span className="truncate">{label}</span>}
                  </NavLink>
                ))}
              </div>
            </div>
          ))}
        </nav>

        <div className="border-t border-white/[0.06] p-3">
          {!collapsed && (
            <div className="mb-2.5 flex items-center gap-2.5 rounded-xl border border-white/[0.07] bg-[#0C1220] p-2.5">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400">
                <ShieldCheck className="h-4 w-4" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-medium text-slate-100">
                  {user?.full_name}
                </p>
                <p className="truncate font-mono text-[10px] uppercase tracking-wider text-blue-400">
                  {user?.role}
                </p>
              </div>
            </div>
          )}
          <button
            onClick={logout}
            title={collapsed ? "Sign Out" : undefined}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-xs font-medium text-slate-300 transition-colors hover:border-rose-500/30 hover:bg-rose-500/10 hover:text-rose-200"
          >
            <LogOut className="h-3.5 w-3.5 shrink-0" />
            {!collapsed && <span>Sign Out</span>}
          </button>
        </div>
      </aside>

      {/* Mobile Drawer Overlay */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/75 backdrop-blur-sm"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 flex w-72 max-w-[85vw] flex-col border-r border-white/[0.08] bg-[#05070E] p-4">
            <div className="mb-4 flex items-center justify-between border-b border-white/[0.06] pb-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-blue-500/35 bg-blue-500/15 text-blue-300">
                  <Cpu className="h-4 w-4" />
                </div>
                <span className="text-sm font-semibold tracking-wider text-slate-50">
                  FORGEOPS
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-white/[0.06]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 space-y-4 overflow-y-auto">
              {NAV_GROUPS.map((grp) => (
                <div key={grp.group}>
                  <p className="mb-1 px-2 font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                    {grp.group}
                  </p>
                  <div className="space-y-1">
                    {grp.items.map(({ to, label, icon: Icon, end }) => (
                      <NavLink
                        key={to}
                        to={to}
                        end={end}
                        className={({ isActive }) =>
                          `flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium ${
                            isActive
                              ? "border border-blue-500/30 bg-blue-500/15 text-blue-200"
                              : "text-slate-400 hover:bg-white/[0.05] hover:text-slate-100"
                          }`
                        }
                      >
                        <Icon className="h-4 w-4 shrink-0" />
                        <span>{label}</span>
                      </NavLink>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Workspace */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex flex-col border-b border-white/[0.06] bg-[#060911]/85 backdrop-blur-xl">
          <div className="flex h-14 items-center justify-between gap-3 px-4 lg:px-8">
            <div className="flex min-w-0 items-center gap-2.5">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Open navigation menu"
                className="rounded-lg border border-white/[0.08] bg-white/[0.03] p-1.5 text-slate-300 hover:bg-white/[0.07] lg:hidden"
              >
                <Menu className="h-4 w-4" />
              </button>
              <div className="flex items-center gap-1.5 text-xs text-slate-400">
                <span className="font-mono text-[11px] uppercase tracking-wider text-slate-500">
                  ForgeOps
                </span>
                <ChevronRight className="h-3.5 w-3.5 text-slate-600" />
                <span className="truncate font-medium text-slate-200">
                  {activeItem.label}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-3 text-xs">
              <div className="hidden items-center gap-2 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1 text-[11px] text-emerald-300 sm:flex">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                <span className="font-mono">Operational</span>
              </div>
              <span className="hidden font-mono text-[11px] text-slate-400 md:inline">
                {user?.email}
              </span>
              <button
                onClick={logout}
                className="rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 py-1 text-xs font-medium text-slate-300 hover:bg-white/[0.08] lg:hidden"
              >
                Sign Out
              </button>
            </div>
          </div>

          {/* Mobile Compact Quick-Nav Bar (zero overflow inside overflow-x-auto) */}
          <div className="flex items-center gap-1.5 overflow-x-auto border-t border-white/[0.04] px-4 py-1.5 lg:hidden">
            {FLAT_NAV.map(({ to, label, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  `whitespace-nowrap rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    isActive
                      ? "border border-blue-500/30 bg-blue-500/15 text-blue-200"
                      : "text-slate-400 hover:text-slate-200"
                  }`
                }
              >
                {label}
              </NavLink>
            ))}
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1440px] flex-1 p-4 sm:p-6 lg:p-8">
          <div key={location.pathname} className="animate-page-enter">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
