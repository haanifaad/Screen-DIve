import React from 'react';

export function GlassCard({
  children,
  className = '',
  hover = false,
  onClick,
}: {
  children: React.ReactNode;
  className?: string;
  hover?: boolean;
  onClick?: () => void;
}) {
  return (
    <div
      onClick={onClick}
      className={`sd-card ${hover ? 'sd-card-hover' : ''} ${onClick ? 'cursor-pointer' : ''} ${className}`}
    >
      {children}
    </div>
  );
}

export function SectionHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-[#eaf4ff]">{title}</h1>
        {subtitle && <p className="text-xs text-[#8ea7c4] mt-0.5">{subtitle}</p>}
      </div>
      {actions && <div className="flex items-center gap-2 flex-wrap">{actions}</div>}
    </div>
  );
}

export function Pill({
  children,
  tone = 'cyan',
  dot = false,
  className = '',
}: {
  children: React.ReactNode;
  tone?: 'cyan' | 'amber' | 'mint' | 'danger' | 'slate';
  dot?: boolean;
  className?: string;
}) {
  const styles: Record<string, string> = {
    cyan: 'bg-[#2ce6f5]/12 text-[#5eefff] border-[#2ce6f5]/30',
    amber: 'bg-[#ff9f43]/12 text-[#ffb870] border-[#ff9f43]/35',
    mint: 'bg-[#60f2b0]/12 text-[#7ef7c0] border-[#60f2b0]/30',
    danger: 'bg-[#ff4d6d]/14 text-[#ff7d95] border-[#ff4d6d]/40',
    slate: 'bg-white/6 text-[#9eb4cc] border-white/12',
  };
  const dots: Record<string, string> = {
    cyan: 'bg-[#2ce6f5]',
    amber: 'bg-[#ff9f43]',
    mint: 'bg-[#60f2b0]',
    danger: 'bg-[#ff4d6d]',
    slate: 'bg-[#8ea7c4]',
  };
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium border ${styles[tone]} ${className}`}
    >
      {dot && <span className={`w-1.5 h-1.5 rounded-full ${dots[tone]}`} />}
      {children}
    </span>
  );
}

export function Btn({
  children,
  onClick,
  variant = 'secondary',
  size = 'md',
  disabled = false,
  type = 'button',
  title,
  className = '',
}: {
  children: React.ReactNode;
  onClick?: () => void;
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'amber' | 'mint';
  size?: 'sm' | 'md' | 'lg';
  disabled?: boolean;
  type?: 'button' | 'submit';
  title?: string;
  className?: string;
}) {
  const vs: Record<string, string> = {
    primary: 'bg-[#2ce6f5] hover:bg-[#49edfa] text-[#04101d] font-semibold shadow-[0_0_20px_rgba(44,230,245,0.28)]',
    secondary: 'bg-[#10243d] hover:bg-[#163052] text-[#dcebff] border border-[#2ce6f5]/22 hover:border-[#2ce6f5]/45',
    ghost: 'bg-transparent hover:bg-white/8 text-[#9db6d3] hover:text-white',
    danger: 'bg-[#ff4d6d]/90 hover:bg-[#ff3357] text-white font-semibold',
    amber: 'bg-[#ff9f43]/18 hover:bg-[#ff9f43]/30 text-[#ffc07c] border border-[#ff9f43]/40',
    mint: 'bg-[#60f2b0]/16 hover:bg-[#60f2b0]/28 text-[#8bfad0] border border-[#60f2b0]/38',
  };
  const ss: Record<string, string> = {
    sm: 'h-7 px-2.5 text-[11px] rounded-lg gap-1.5',
    md: 'h-9 px-3.5 text-xs rounded-xl gap-2',
    lg: 'h-10 px-4 text-sm rounded-xl gap-2',
  };
  return (
    <button
      type={type}
      title={title}
      disabled={disabled}
      onClick={onClick}
      className={`inline-flex items-center justify-center transition duration-150 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap ${vs[variant]} ${ss[size]} ${className}`}
    >
      {children}
    </button>
  );
}

export function Toggle({
  checked,
  onChange,
  disabled = false,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative w-10 h-5.5 rounded-full transition duration-150 shrink-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
        checked ? 'bg-[#2ce6f5]' : 'bg-[#1a2f4b] border border-white/15'
      }`}
    >
      <span
        className={`absolute top-0.5 left-0.5 w-4.5 h-4.5 rounded-full bg-white shadow transition-transform duration-150 ${
          checked ? 'translate-x-4.5' : 'translate-x-0'
        }`}
      />
    </button>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center py-12 px-4 text-center">
      <div className="w-12 h-12 rounded-2xl bg-[#2ce6f5]/10 border border-[#2ce6f5]/20 flex items-center justify-center text-[#2ce6f5] mb-3">
        {icon}
      </div>
      <div className="text-sm font-semibold text-[#eaf4ff]">{title}</div>
      <div className="text-xs text-[#7f98b5] max-w-sm mt-1">{description}</div>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
