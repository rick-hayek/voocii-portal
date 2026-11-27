'use client';

import type { NavItem } from '@portal/shared';
import {
  Book,
  Briefcase,
  FileText,
  Flame,
  Globe,
  Home,
  Link2,
  Settings,
  User,
  Workflow,
  Wrench,
} from 'lucide-react';
import { Link } from '@/i18n/routing';

export interface NavTranslator {
  (key: never): string;
  has: (key: never) => boolean;
}

export function getNavIcon(href: string) {
  switch (href) {
    case '/':
      return <Home className="h-4 w-4 shrink-0" />;
    case '/blog':
      return <FileText className="h-4 w-4 shrink-0" />;
    case '/trending':
      return <Flame className="h-4 w-4 shrink-0" />;
    case '/workflow':
      return <Workflow className="h-4 w-4 shrink-0" />;
    case '/portfolio':
      return <Briefcase className="h-4 w-4 shrink-0" />;
    case '/books':
      return <Book className="h-4 w-4 shrink-0" />;
    case '/links':
      return <Link2 className="h-4 w-4 shrink-0" />;
    case '/tools':
      return <Wrench className="h-4 w-4 shrink-0" />;
    case '/about':
      return <User className="h-4 w-4 shrink-0" />;
    case '/admin':
      return <Settings className="h-4 w-4 shrink-0" />;
    default:
      return <Globe className="h-4 w-4 shrink-0" />;
  }
}

export function translateNavLabel(t: NavTranslator, rawLabel: string): string {
  if (t.has(rawLabel as never)) return t(rawLabel as never);
  const lower = rawLabel.toLowerCase();
  if (t.has(lower as never)) return t(lower as never);
  return rawLabel;
}

export function isNavItemActive(item: NavItem, pathname: string): boolean {
  if (item.children && item.children.length > 0) {
    return item.children.some(
      (child) => pathname === child.href || pathname.startsWith(`${child.href}/`),
    );
  }
  if (item.href === '/') return pathname === '/';
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}

interface NavDropdownItemProps {
  item: NavItem;
  pathname: string;
  translatedLabel: string;
  t: NavTranslator;
  variant: 'classic' | 'metro';
  linkTextClass: string;
  activeClass: string;
  inactiveClass: string;
}

export function NavDropdownItem({
  item,
  pathname,
  translatedLabel,
  t,
  variant,
  linkTextClass,
  activeClass,
  inactiveClass,
}: NavDropdownItemProps) {
  const active = isNavItemActive(item, pathname);
  const children = item.children ?? [];

  if (children.length === 0) {
    return (
      <Link
        href={item.href as never}
        className={`transition-colors whitespace-nowrap ${linkTextClass} ${
          active ? activeClass : inactiveClass
        }`}
      >
        {translatedLabel}
      </Link>
    );
  }

  return (
    <div className="group relative">
      <Link
        href={item.href as never}
        aria-haspopup="menu"
        className={`inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${linkTextClass} ${
          active ? activeClass : inactiveClass
        }`}
      >
        <span>{translatedLabel}</span>
        <span
          aria-hidden="true"
          className="inline-flex flex-col gap-[2.5px] transition-transform duration-150 group-hover:rotate-90 group-focus-within:rotate-90"
        >
          <span className="block h-[1.5px] w-2.5 rounded-full bg-current opacity-80" />
          <span className="block h-[1.5px] w-2.5 rounded-full bg-current opacity-80" />
          <span className="block h-[1.5px] w-2.5 rounded-full bg-current opacity-80" />
        </span>
      </Link>

      <div className="pointer-events-none invisible absolute left-1/2 top-full z-50 -translate-x-1/2 pt-2.5 opacity-0 transition-all duration-150 group-hover:pointer-events-auto group-hover:visible group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:visible group-focus-within:opacity-100">
        <div
          role="menu"
          className={
            variant === 'metro'
              ? 'min-w-[168px] border border-[#333535] bg-[#1a1c1c] p-1.5 shadow-2xl'
              : 'min-w-[172px] rounded-2xl border border-[var(--portal-color-border)] bg-[var(--portal-color-surface)] p-1.5 shadow-xl ring-1 ring-black/5'
          }
        >
          {children.map((child) => {
            const childLabel = translateNavLabel(t, child.label);
            const childActive = pathname === child.href || pathname.startsWith(`${child.href}/`);

            return (
              <Link
                key={child.href}
                href={child.href as never}
                role="menuitem"
                className={
                  variant === 'metro'
                    ? `flex items-center gap-2.5 px-3 py-2 font-mono text-xs uppercase tracking-wider transition-colors no-underline ${
                        childActive
                          ? 'bg-[#1e2020] font-bold text-[#00e3fd]'
                          : 'text-[#9c8f78] hover:bg-[#232626] hover:text-[#00e3fd]'
                      }`
                    : `flex items-center gap-2.5 rounded-xl px-3.5 py-2 text-[0.84rem] transition-colors no-underline ${
                        childActive
                          ? 'bg-[var(--portal-color-primary-soft)] font-semibold text-[var(--portal-color-primary)]'
                          : 'font-medium text-[var(--portal-color-text-secondary)] hover:bg-[var(--portal-color-surface-alt)] hover:text-[var(--portal-color-text)]'
                      }`
                }
              >
                <span
                  className={
                    childActive
                      ? variant === 'metro'
                        ? 'text-[#00e3fd]'
                        : 'text-[var(--portal-color-primary)]'
                      : 'opacity-75'
                  }
                >
                  {getNavIcon(child.href)}
                </span>
                <span>{childLabel}</span>
              </Link>
            );
          })}
        </div>
      </div>
    </div>
  );
}
