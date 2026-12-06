import {
  Activity,
  Bot,
  CheckSquare,
  Cpu,
  FileText,
  GitBranch,
  Inbox,
  LayoutDashboard,
  LogOut,
  ScrollText,
  Settings,
  ShieldCheck,
  Wrench,
} from "lucide-react";
import { NavLink, Outlet } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";

const NAV_ITEMS = [
  { to: "/", label: "Command Center", icon: LayoutDashboard, end: true },
  { to: "/requests", label: "Requests", icon: Inbox },
  { to: "/workflows", label: "Workflows", icon: GitBranch },
  { to: "/agents", label: "AI Agents", icon: Bot },
  { to: "/knowledge", label: "Knowledge Center", icon: FileText },
  { to: "/approvals", label: "Approvals", icon: CheckSquare },
  { to: "/integrations", label: "Integrations", icon: Wrench },
  { to: "/observability", label: "Observability", icon: Activity },
  { to: "/audit-logs", label: "Audit Logs", icon: ScrollText },
  { to: "/settings", label: "Settings", icon: Settings },
];

export function AppLayout() {
  const { user, logout } = useAuth();

  return (
    <div className="flex min-h-screen bg-[#080B11] text-slate-100">
      {/* Left Enterprise Rail */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-slate-800/80 bg-[#0B0F17] lg:flex">
        <div className="flex h-16 items-center gap-3 border-b border-slate-800/80 px-5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-cyan-500/30 bg-cyan-500/10 text-cyan-400">
            <Cpu className="h-4 w-4" />
          </div>
          <div>
            <div className="text-sm font-semibold tracking-wide text-slate-100">
              FORGEOPS
            </div>
            <div className="text-[11px] text-slate-400">
              Agentic Operations
            </div>
          </div>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
          {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  isActive
                    ? "border border-cyan-500/25 bg-cyan-500/10 text-cyan-300"
                    : "border border-transparent text-slate-400 hover:bg-slate-800/50 hover:text-slate-200"
                }`
              }
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="border-t border-slate-800/80 p-4">
          <div className="mb-3 flex items-center gap-2.5 rounded-lg border border-slate-800 bg-[#0F141E] p-2.5">
            <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-400" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-medium text-slate-200">
                {user?.full_name}
              </p>
              <p className="truncate font-mono text-[11px] uppercase text-cyan-400">
                {user?.role}
              </p>
            </div>
          </div>
          <button
            onClick={logout}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-800 bg-slate-900/60 px-3 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:border-slate-700 hover:bg-slate-800"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 items-center justify-between border-b border-slate-800/80 bg-[#0B0F17]/80 px-4 backdrop-blur lg:px-8">
          <div className="flex items-center gap-2 overflow-x-auto lg:hidden">
            {NAV_ITEMS.map(({ to, label, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  `whitespace-nowrap rounded px-2.5 py-1 text-xs font-medium ${
                    isActive
                      ? "bg-cyan-500/15 text-cyan-300"
                      : "text-slate-400 hover:text-slate-200"
                  }`
                }
              >
                {label}
              </NavLink>
            ))}
          </div>
          <div className="hidden items-center gap-2 text-xs text-slate-400 lg:flex">
            <span className="h-2 w-2 rounded-full bg-emerald-400" />
            <span>Intelligence That Moves Operations Forward</span>
          </div>
          <div className="ml-auto flex items-center gap-3 text-xs text-slate-400">
            <span className="hidden font-mono sm:inline">{user?.email}</span>
            <button
              onClick={logout}
              className="rounded border border-slate-800 px-2 py-1 text-slate-300 hover:bg-slate-800 lg:hidden"
            >
              Sign Out
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1440px] flex-1 p-4 lg:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
