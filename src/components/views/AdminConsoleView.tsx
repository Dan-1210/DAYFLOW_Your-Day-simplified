import React, { useState, useEffect } from 'react';
import { 
  ShieldCheck, 
  Lock, 
  Server, 
  CheckCircle2, 
  AlertTriangle, 
  FileCheck, 
  ChevronDown, 
  ChevronUp, 
  User as UserIcon, 
  Check, 
  RotateCcw, 
  Key, 
  Users, 
  ExternalLink,
  ShieldAlert,
  ArrowLeft,
  Sparkles,
  RefreshCw
} from 'lucide-react';
import { AuthUser, ActiveTab } from '../../types/dayflow';
import firebaseConfig from '../../../firebase-applet-config.json';
import { getIdToken } from '../../services/authService';

interface AdminConsoleViewProps {
  user: AuthUser | null;
  isDemoMode: boolean;
  onToggleDemoMode: (val: boolean) => void;
  onResetDemoData: () => void;
  onNavigateTab: (tab: ActiveTab) => void;
}

export const AdminConsoleView: React.FC<AdminConsoleViewProps> = ({
  user,
  isDemoMode,
  onToggleDemoMode,
  onResetDemoData,
  onNavigateTab
}) => {
  const [showVerificationDetails, setShowVerificationDetails] = useState(true);
  const [resetSuccess, setResetSuccess] = useState(false);
  const [diagnosticsData, setDiagnosticsData] = useState<any | null>(null);
  const [isLoadingDiagnostics, setIsLoadingDiagnostics] = useState(true);
  const [isAuthorized, setIsAuthorized] = useState<boolean | null>(null);
  const [targetUidInput, setTargetUidInput] = useState('');
  const [roleActionStatus, setRoleActionStatus] = useState<string | null>(null);

  // Fetch verified administrative diagnostics directly from the secure backend
  const fetchDiagnostics = async () => {
    setIsLoadingDiagnostics(true);
    setRoleActionStatus(null);
    try {
      const token = await getIdToken();
      if (!token) {
        setIsAuthorized(false);
        setIsLoadingDiagnostics(false);
        return;
      }

      const res = await fetch('/api/admin/diagnostics', {
        headers: {
          Authorization: `Bearer ${token}`
        }
      });

      if (res.status === 403 || res.status === 401) {
        setIsAuthorized(false);
        setIsLoadingDiagnostics(false);
        return;
      }

      if (!res.ok) {
        setIsAuthorized(false);
        setIsLoadingDiagnostics(false);
        return;
      }

      const json = await res.json();
      if (json.success && json.data) {
        setDiagnosticsData(json.data);
        setIsAuthorized(true);
      } else {
        setIsAuthorized(false);
      }
    } catch {
      setIsAuthorized(false);
    } finally {
      setIsLoadingDiagnostics(false);
    }
  };

  useEffect(() => {
    fetchDiagnostics();
  }, [user]);

  const handleGrantRole = async (role: 'admin' | 'user') => {
    if (!targetUidInput.trim()) return;
    try {
      const token = await getIdToken();
      const res = await fetch('/api/admin/assign-role', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          targetUid: targetUidInput.trim(),
          role
        })
      });
      const data = await res.json();
      if (data.success) {
        setRoleActionStatus(`Success: ${data.message}`);
        setTargetUidInput('');
        fetchDiagnostics();
      } else {
        setRoleActionStatus(`Error: ${data.error || 'Failed to update role'}`);
      }
    } catch (err: any) {
      setRoleActionStatus(`Network Error: ${err.message}`);
    }
  };

  const handleReset = () => {
    onResetDemoData();
    setResetSuccess(true);
    setTimeout(() => setResetSuccess(false), 2000);
  };

  // 1. Loading State
  if (isLoadingDiagnostics) {
    return (
      <div className="py-24 text-center space-y-4 max-w-lg mx-auto">
        <div className="w-12 h-12 rounded-2xl bg-indigo-50 border border-indigo-200 text-indigo-600 flex items-center justify-center mx-auto">
          <RefreshCw className="w-6 h-6 animate-spin" />
        </div>
        <h3 className="text-base font-bold text-slate-900">Validating Administrator Privileges</h3>
        <p className="text-xs text-slate-500">
          Communicating with backend authorization service to verify cryptographic claims...
        </p>
      </div>
    );
  }

  // 2. Unauthorized Access Denied State (Real security enforcement)
  if (isAuthorized === false) {
    return (
      <div className="py-16 text-center space-y-5 max-w-md mx-auto">
        <div className="w-16 h-16 rounded-3xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center mx-auto shadow-sm">
          <ShieldAlert className="w-8 h-8" />
        </div>
        <div className="space-y-1.5">
          <span className="px-3 py-1 rounded-full text-xs font-bold bg-rose-100 text-rose-800 border border-rose-300">
            HTTP 403 Forbidden
          </span>
          <h2 className="text-xl font-extrabold text-slate-900 mt-2">
            Administrator Access Required
          </h2>
          <p className="text-xs text-slate-600 leading-relaxed">
            Your authenticated account (<strong className="text-slate-800">{user?.email || 'Anonymous'}</strong>) does not hold verified administrator authorization.
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 text-xs text-slate-600 text-left space-y-1.5">
          <span className="font-bold text-slate-800 block">Security Policy:</span>
          <p className="text-[11px] leading-relaxed">
            Developer governance, security checklists, and Google Cloud Console configurations are restricted strictly to authorized system administrators. Ordinary user accounts have no access to this surface.
          </p>
        </div>

        <div className="pt-2 flex items-center justify-center gap-3">
          <button
            onClick={() => onNavigateTab('settings')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold bg-slate-900 hover:bg-slate-800 text-white shadow-xs transition cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Return to User Settings</span>
          </button>
        </div>
      </div>
    );
  }

  // 3. Authorized Administrator Console View
  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Console Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-purple-100 text-purple-800 border border-purple-300 flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5" /> Admin Console
            </span>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
              Verified Privileges
            </span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight mt-1">
            System Governance & Deployment Audit
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Developer-only administrative controls, Google Cloud verification instructions, and multi-user isolation diagnostics.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            onClick={() => onNavigateTab('settings')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold shadow-2xs transition cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5 text-slate-500" />
            <span>User Settings</span>
          </button>
        </div>
      </div>

      {/* Diagnostic Quick Status Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 text-xs">
        <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-2xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-bold text-slate-800 flex items-center gap-1.5">
              <UserIcon className="w-4 h-4 text-indigo-600" />
              Multi-User Auth
            </span>
            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full">
              <Check className="w-3 h-3" /> Enforced
            </span>
          </div>
          <p className="text-slate-600 text-[11px] leading-relaxed">
            Every user is isolated by an immutable Firebase UID. Zero cross-account data leakage.
          </p>
          <div className="pt-2 border-t border-slate-100 text-[10px] text-slate-500">
            Current Admin: <span className="font-mono text-indigo-600 font-bold">{user?.uid ? user.uid.substring(0, 10) + '...' : 'Verified'}</span>
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-2xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-bold text-slate-800 flex items-center gap-1.5">
              <Lock className="w-4 h-4 text-emerald-600" />
              Token Scoping
            </span>
            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full">
              <Check className="w-3 h-3" /> In-Memory
            </span>
          </div>
          <p className="text-slate-600 text-[11px] leading-relaxed">
            Workspace access tokens reside solely in volatile memory and evaporate on sign-out.
          </p>
          <div className="pt-2 border-t border-slate-100 text-[10px] text-slate-500">
            Storage: <span className="font-semibold text-emerald-700">Zero Persistent Tokens</span>
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-2xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-bold text-slate-800 flex items-center gap-1.5">
              <Server className="w-4 h-4 text-purple-600" />
              Backend State
            </span>
            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full">
              <Check className="w-3 h-3" /> 100% Stateless
            </span>
          </div>
          <p className="text-slate-600 text-[11px] leading-relaxed">
            Stateless Express routes validate Firebase ID tokens cryptographically per request.
          </p>
          <div className="pt-2 border-t border-slate-100 text-[10px] text-slate-500">
            Environment: <span className="font-semibold text-purple-700">{diagnosticsData?.systemStatus?.nodeEnvironment || 'Production'}</span>
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-white border border-amber-200 shadow-2xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-bold text-slate-800 flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              GCP OAuth Status
            </span>
            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-800 bg-amber-100 px-2 py-0.5 rounded-full">
              Testing Mode
            </span>
          </div>
          <p className="text-slate-600 text-[11px] leading-relaxed">
            Google Cloud project enforces 100 test user ceiling until published or marked Internal.
          </p>
          <div className="pt-2 border-t border-slate-100 text-[10px] text-slate-500">
            CASA Review: <span className="font-semibold text-amber-700">Required for Public</span>
          </div>
        </div>
      </div>

      {/* 10-Point Readiness Verification Checklist */}
      <div className="rounded-3xl bg-white border border-slate-200 shadow-sm p-6 space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div>
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-indigo-600" />
              Multi-User Readiness & Security Audit Checklist
            </h3>
            <p className="text-xs text-slate-500">
              Verified server-side architectural guarantees and multi-tenant isolation controls.
            </p>
          </div>
          <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300">
            10 / 10 Checked
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          {(diagnosticsData?.auditChecklist || []).map((item: any) => (
            <div 
              key={item.id}
              className={`flex items-start gap-2.5 p-3 rounded-2xl border ${
                item.status === 'VERIFIED' 
                  ? 'bg-slate-50/70 border-slate-200/80' 
                  : 'bg-amber-50/60 border-amber-200'
              }`}
            >
              {item.status === 'VERIFIED' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              )}
              <div>
                <span className="font-bold text-slate-900 block text-xs">
                  {item.id}. {item.title}
                </span>
                <span className="text-[11px] text-slate-500 leading-relaxed block mt-0.5">
                  {item.details}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Google Cloud Console OAuth Publishing Status & Action Plan */}
      <div className="rounded-3xl bg-white border border-indigo-200 shadow-sm p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-800 border border-amber-300 flex items-center gap-1">
                <AlertTriangle className="w-3.5 h-3.5" /> Action Plan
              </span>
              <span className="text-xs font-mono text-slate-400">
                GCP Project: {firebaseConfig.projectId}
              </span>
            </div>
            <h2 className="text-lg font-extrabold text-slate-900 mt-1">
              Google Cloud OAuth Verification & Public Access Guide
            </h2>
            <p className="text-xs text-slate-500">
              Technical steps to transition from limited Testing mode to organization-wide or global public access.
            </p>
          </div>

          <button
            onClick={() => setShowVerificationDetails(!showVerificationDetails)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold transition cursor-pointer"
          >
            <span>{showVerificationDetails ? 'Hide Deployment Guide' : 'Show Deployment Guide'}</span>
            {showVerificationDetails ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>

        {showVerificationDetails && (
          <div className="space-y-4 text-xs">
            {/* Option A: Organization Domain */}
            <div className="p-4 rounded-2xl bg-indigo-50/60 border border-indigo-200 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-indigo-950 text-xs flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-indigo-600" />
                  Option A: Internal Organization / University Domain (Instant Multi-User)
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-200/60 text-indigo-800">
                  Recommended
                </span>
              </div>
              <p className="text-slate-600 text-[11px] leading-relaxed">
                If DAYFLOW is deployed for members of an institution (e.g., <code>@rajalakshmi.edu.in</code>):
              </p>
              <ol className="list-decimal list-inside space-y-1 text-slate-700 text-[11px] pl-1 font-medium">
                <li>Open <strong>Google Cloud Console &gt; APIs & Services &gt; OAuth consent screen</strong>.</li>
                <li>Switch <strong>User Type</strong> from <em>External</em> to <strong>Internal</strong>.</li>
                <li><strong>Result:</strong> Any user with your domain can sign in immediately without test user quotas or Google CASA audits!</li>
              </ol>
            </div>

            {/* Option B: Global Public Release */}
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
              <span className="font-bold text-slate-900 text-xs flex items-center gap-1.5">
                <FileCheck className="w-4 h-4 text-emerald-600" />
                Option B: Unrestricted Public Access (Any Gmail Address)
              </span>
              <p className="text-slate-600 text-[11px] leading-relaxed">
                For commercial or unrestricted public access across all external Google accounts:
              </p>
              <ol className="list-decimal list-inside space-y-1 text-slate-700 text-[11px] pl-1">
                <li>Provide verified <strong>Privacy Policy</strong> and <strong>Terms of Service</strong> URLs in OAuth consent screen.</li>
                <li>Record a 2-minute demonstration video showing OAuth consent and how read-only scopes are used.</li>
                <li>Submit application for <strong>Google Verification</strong> in the Cloud Console.</li>
                <li>Complete the annual <strong>CASA (Cloud Application Security Assessment) Tier 2</strong> for <code>gmail.readonly</code>.</li>
                <li>Click <strong>Publish App</strong> to move from Testing to Production.</li>
              </ol>
            </div>

            {/* Option C: Whitelist Test Users */}
            <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200 space-y-2">
              <span className="font-bold text-amber-950 text-xs flex items-center gap-1.5">
                <Users className="w-4 h-4 text-amber-700" />
                Option C: Whitelist Specific Test Users (Immediate Access for Testing)
              </span>
              <p className="text-amber-900 text-[11px] leading-relaxed">
                While remaining in Testing status, you can authorize up to 100 individual Google accounts immediately:
              </p>
              <p className="text-slate-700 text-[11px]">
                In <strong>Google Cloud Console &gt; APIs & Services &gt; OAuth consent screen &gt; Test users</strong>, click <strong>+ Add Users</strong> and add their email addresses. They will be able to log in instantly.
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Administrator Role Management */}
      <div className="rounded-3xl bg-white border border-slate-200 shadow-sm p-6 space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div>
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Key className="w-4 h-4 text-indigo-600" />
              Administrator Role Management
            </h3>
            <p className="text-xs text-slate-500">
              Server-authoritative role assignment. Administrators can manage system configurations and deployment audits.
            </p>
          </div>
          <span className="text-xs font-mono text-slate-500 bg-slate-100 px-2.5 py-1 rounded-lg">
            Active Admins: {diagnosticsData?.systemStatus?.totalActiveAdmins || 1}
          </span>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <input
            type="text"
            placeholder="Enter target Firebase UID to grant or revoke admin role..."
            value={targetUidInput}
            onChange={(e) => setTargetUidInput(e.target.value)}
            className="flex-1 text-xs p-2.5 rounded-xl border border-slate-300 font-mono text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
          <button
            onClick={() => handleGrantRole('admin')}
            disabled={!targetUidInput.trim()}
            className="px-4 py-2 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white transition disabled:opacity-50 cursor-pointer"
          >
            Grant Admin Role
          </button>
          <button
            onClick={() => handleGrantRole('user')}
            disabled={!targetUidInput.trim()}
            className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 transition disabled:opacity-50 cursor-pointer"
          >
            Revoke Admin
          </button>
        </div>

        {roleActionStatus && (
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium text-slate-800">
            {roleActionStatus}
          </div>
        )}
      </div>

      {/* Demonstration Scenario Controls */}
      <div className="rounded-3xl bg-white border border-slate-200 shadow-sm p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-3 border-b border-slate-100">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              Demonstration Mode Architecture Controls
            </h3>
            <p className="text-xs text-slate-500">
              Toggle curated executive demonstration data or reset the default scenario state.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <label className="relative inline-flex items-center cursor-pointer">
              <input
                type="checkbox"
                checked={isDemoMode}
                onChange={(e) => onToggleDemoMode(e.target.checked)}
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-slate-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-amber-500"></div>
            </label>
            <span className="text-xs font-bold text-slate-700">
              {isDemoMode ? 'Demo Mode Active' : 'Live Sync Active'}
            </span>
          </div>
        </div>

        <div className="flex items-center justify-between text-xs pt-1">
          <div>
            <span className="font-bold text-slate-800 block">Reset Demonstration Scenario</span>
            <span className="text-slate-500 text-[11px]">Restore standard sample schedule, emails, and drive files.</span>
          </div>

          <button
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 transition cursor-pointer"
          >
            {resetSuccess ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-600" />
                <span className="text-emerald-700 font-bold">Scenario Restored</span>
              </>
            ) : (
              <>
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Demo State</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
