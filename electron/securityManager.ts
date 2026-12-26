import { AuditEntry, InteractionMode, PermissionSettings, WindowInfo } from '../src/types/screendive';
import crypto from 'crypto';

export const DEFAULT_SENSITIVE_KEYWORDS = [
  'keepass',
  '1password',
  'bitwarden',
  'lastpass',
  'dashlane',
  'proton pass',
  'authy',
  'windows security',
  'credential manager',
  'private browsing',
  'incognito',
  'inprivate',
  'bank',
  'paypal',
  'stripe dashboard',
  'checkout',
  'sign in',
  'login',
  'password',
  'ssh key',
  'seed phrase',
  'recovery phrase',
  'wallet',
];

export const DEFAULT_PERMISSIONS: PermissionSettings = {
  allowedMonitors: [], // empty = all monitors allowed
  blockedApps: ['keepass', '1password', 'bitwarden', 'lastpass', 'credentialmanager'],
  allowedApps: [],
  sensitiveWindowProtection: true,
  sensitiveKeywords: [...DEFAULT_SENSITIVE_KEYWORDS],
  passwordFieldProtection: true,
  privateSessionMode: false,
  localProcessingOnly: false,
  hybridLocalOffload: true,
  localFallbackModel: 'qwen3:4b',
  clipboardConsentRequired: true,
  requireActionConfirmation: false,
  confirmMode: 'matters',
  virtualInputMode: 'ai_cursor_restore',
  actionSpeed: 'normal',
  narrateActions: false,
  smoothCursor: true,
  showOverlayDuringSession: true,
  showHudPill: true,
  emergencyHotkey: 'CommandOrControl+Alt+Shift+Escape',
  hudHotkey: 'CommandOrControl+Shift+D',
  voiceMode: 'auto',
  voiceSilenceMs: 600,
  voiceHotkey: 'CommandOrControl+Shift+M',
  captureFps: 8,
  sparkBridgeEnabled: false,
};

export interface PolicyCheckResult {
  allowed: boolean;
  reason?: string;
}

export class SecurityManager {
  private permissions: PermissionSettings;
  private emergencyStopped = false;
  private auditLogs: AuditEntry[] = [];
  private onAudit?: (entry: AuditEntry) => void;

  constructor(initial: PermissionSettings, onAudit?: (entry: AuditEntry) => void) {
    this.permissions = { ...DEFAULT_PERMISSIONS, ...initial, sparkBridgeEnabled: false };
    this.onAudit = onAudit;
  }

  public updatePermissions(next: Partial<PermissionSettings>): PermissionSettings {
    // SPARK agent bridge is permanently disabled for agent invocation inside Screen Dive v1.0.
    this.permissions = {
      ...this.permissions,
      ...next,
      sparkBridgeEnabled: false,
    };
    this.audit('info', 'permission', 'Updated permission & privacy policies');
    return this.getPermissions();
  }

  public getPermissions(): PermissionSettings {
    return { ...this.permissions, sparkBridgeEnabled: false };
  }

  public isEmergencyStopped(): boolean {
    return this.emergencyStopped;
  }

  public triggerEmergencyStop(source = 'user'): void {
    this.emergencyStopped = true;
    this.audit('stop', 'control', `EMERGENCY STOP triggered (${source})`);
  }

  public resetEmergencyStop(): void {
    this.emergencyStopped = false;
    this.audit('allow', 'control', 'Emergency stop reset by user');
  }

  public getAuditLogs(): AuditEntry[] {
    return this.auditLogs.slice(-300).reverse();
  }

  public audit(
    level: AuditEntry['level'],
    category: AuditEntry['category'],
    message: string,
    app?: string
  ): AuditEntry {
    const entry: AuditEntry = {
      id: crypto.randomUUID(),
      timestamp: new Date().toISOString(),
      level,
      category,
      message,
      app,
    };
    this.auditLogs.push(entry);
    if (this.auditLogs.length > 600) {
      this.auditLogs.splice(0, this.auditLogs.length - 600);
    }
    if (this.onAudit) this.onAudit(entry);
    return entry;
  }

  public isMonitorAllowed(monitorIndex: number): PolicyCheckResult {
    const allowed = this.permissions.allowedMonitors;
    if (allowed.length === 0) return { allowed: true };
    if (allowed.includes(monitorIndex)) return { allowed: true };
    return { allowed: false, reason: `Monitor ${monitorIndex + 1} is blocked by monitor permissions.` };
  }

  public isWindowSensitive(win: WindowInfo | null): { sensitive: boolean; reason?: string } {
    if (!win) return { sensitive: false };
    const proc = (win.processName || '').toLowerCase();
    const title = (win.title || '').toLowerCase();

    // Never block Screen Dive's own window as sensitive
    if (title.startsWith('screen dive') || proc === 'electron' && title.includes('screen dive')) {
      return { sensitive: false };
    }

    if (this.permissions.blockedApps.some((b) => b.trim() && proc.includes(b.trim().toLowerCase()))) {
      return { sensitive: true, reason: `Application '${win.processName}' is in blocked apps list.` };
    }

    if (this.permissions.sensitiveWindowProtection) {
      const hit = this.permissions.sensitiveKeywords.find((kw) => {
        const k = kw.trim().toLowerCase();
        return k.length > 0 && (title.includes(k) || proc.includes(k));
      });
      if (hit) {
        return { sensitive: true, reason: `Sensitive window protection matched '${hit}'.` };
      }
    }

    if (this.permissions.passwordFieldProtection && win.isPasswordFocused) {
      return { sensitive: true, reason: 'Password field has keyboard focus.' };
    }

    return { sensitive: false };
  }

  public canCapture(monitorIndex: number, activeWindow: WindowInfo | null): PolicyCheckResult {
    const mon = this.isMonitorAllowed(monitorIndex);
    if (!mon.allowed) {
      this.audit('block', 'permission', mon.reason || 'Monitor blocked');
      return mon;
    }
    const sens = this.isWindowSensitive(activeWindow);
    if (sens.sensitive) {
      return { allowed: false, reason: sens.reason };
    }
    return { allowed: true };
  }

  public canControlInput(mode: InteractionMode, activeWindow: WindowInfo | null, actionName: string): PolicyCheckResult {
    if (this.emergencyStopped) {
      this.audit('stop', 'control', `Blocked '${actionName}' — Emergency Stop is active`);
      return { allowed: false, reason: 'Emergency Stop is active. Reset it to continue.' };
    }
    if (mode === 'observe') {
      this.audit('block', 'permission', `Blocked '${actionName}' in Observe mode (read-only)`);
      return { allowed: false, reason: 'Screen Dive is in Observe mode (no computer actions allowed). Switch to Control or Automate.' };
    }
    if (activeWindow) {
      const proc = (activeWindow.processName || '').toLowerCase();
      if (this.permissions.allowedApps.length > 0) {
        const isAllowed = this.permissions.allowedApps.some((a) => proc.includes(a.trim().toLowerCase()));
        if (!isAllowed) {
          const reason = `App '${activeWindow.processName}' is not in the allowed apps list.`;
          this.audit('block', 'permission', reason, activeWindow.processName);
          return { allowed: false, reason };
        }
      }
      const sens = this.isWindowSensitive(activeWindow);
      if (sens.sensitive) {
        const reason = `Blocked '${actionName}': ${sens.reason}`;
        this.audit('block', 'privacy', reason, activeWindow.processName);
        return { allowed: false, reason };
      }
    }
    return { allowed: true };
  }

  public isActionRisky(actionType: string, label: string, params: Record<string, unknown>): { risky: boolean; reason?: string } {
    const mode = this.permissions.confirmMode || (this.permissions.requireActionConfirmation ? 'all' : 'matters');
    if (mode === 'never') return { risky: false };
    if (mode === 'all') return { risky: true, reason: 'Confirmation required for every action.' };

    const text = `${actionType} ${label} ${JSON.stringify(params)}`.toLowerCase();
    const riskyMatch = text.match(
      /\b(delete|remove|erase|trash|format|uninstall|purchase|buy|checkout|pay|payment|send email|send message|submit|transfer|wire|confirm order|shutdown|restart|sign out|log out)\b/
    );
    if (riskyMatch) {
      return { risky: true, reason: `Confirm potentially impactful action ("${riskyMatch[1]}").` };
    }
    return { risky: false };
  }

  public canCallCloudAi(provider: string): PolicyCheckResult {
    if (this.permissions.localProcessingOnly && provider !== 'ollama' && provider !== 'custom') {
      const reason = `Local processing mode is enabled. Cloud AI provider '${provider}' is blocked.`;
      this.audit('block', 'privacy', reason);
      return { allowed: false, reason };
    }
    return { allowed: true };
  }
}
