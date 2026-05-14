import { Link, useLocation } from "wouter";
import { 
  LayoutDashboard, 
  FileSpreadsheet, 
  Upload, 
  Database, 
  Settings as SettingsIcon, 
  History 
} from "lucide-react";
import { cn } from "@/lib/utils";

const navItems = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/analyze", label: "Analyze Sheet", icon: Upload },
  { href: "/generate", label: "Generate Sheet", icon: FileSpreadsheet },
  { href: "/routes", label: "Route Database", icon: Database },
  { href: "/history", label: "Generation History", icon: History },
  { href: "/settings", label: "Settings", icon: SettingsIcon },
];

export function Layout({ children }: { children: React.ReactNode }) {
  const [location] = useLocation();

  return (
    <div className="flex h-screen w-full bg-muted/40">
      <aside className="w-64 flex-col border-r bg-sidebar text-sidebar-foreground hidden md:flex">
        <div className="flex h-14 items-center border-b border-sidebar-border px-6">
          <span className="font-bold text-lg text-sidebar-primary-foreground tracking-tight">Freemans TADA</span>
        </div>
        <nav className="flex-1 space-y-1 p-4">
          {navItems.map((item) => {
            const isActive = location === item.href;
            return (
              <Link 
                key={item.href} 
                href={item.href}
                className={cn(
                  "flex items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium transition-colors",
                  isActive 
                    ? "bg-sidebar-primary text-sidebar-primary-foreground" 
                    : "text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
                )}
                data-testid={`nav-${item.label.toLowerCase().replace(/\s+/g, '-')}`}
              >
                <item.icon className="h-4 w-4" />
                {item.label}
              </Link>
            );
          })}
        </nav>
      </aside>
      <main className="flex-1 flex flex-col min-h-0 overflow-hidden">
        <header className="flex h-14 items-center gap-4 border-b bg-background px-6">
          <h1 className="text-lg font-semibold capitalize">
            {navItems.find(i => i.href === location)?.label || "Page"}
          </h1>
        </header>
        <div className="flex-1 overflow-auto p-6">
          {children}
        </div>
      </main>
    </div>
  );
}
