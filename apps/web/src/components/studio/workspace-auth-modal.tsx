'use client';

import * as React from 'react';
import { Button, Input } from '@knowly/ui';
import { Modal } from 'oryn-ui/modal';
import { Alert, AlertDescription } from 'oryn-ui/alert';
import { Building2, LogOut } from 'lucide-react';
import { WorkspaceProfile } from '@/hooks/use-workspace-auth';

interface WorkspaceAuthModalProps {
  isOpen: boolean;
  authProfile: WorkspaceProfile | null;
  authError: string | null;
  isSubmitting: boolean;
  onClearError: () => void;
  onClose: () => void;
  onAuthenticate: (
    mode: 'login' | 'register',
    payload: { name: string; email: string; password: string; organizationName?: string },
  ) => Promise<WorkspaceProfile | null>;
  onLogout: () => Promise<void>;
}

/**
 * Multi-tenant workspace sign-in, account registration, and active session dialog.
 */
export function WorkspaceAuthModal({
  isOpen,
  authProfile,
  authError,
  isSubmitting,
  onClearError,
  onClose,
  onAuthenticate,
  onLogout,
}: WorkspaceAuthModalProps) {
  const [mode, setMode] = React.useState<'login' | 'register'>('login');
  const [name, setName] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [orgName, setOrgName] = React.useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const profile = await onAuthenticate(mode, {
      name,
      email,
      password,
      organizationName: orgName,
    });
    if (profile) {
      setPassword('');
      onClose();
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={authProfile ? 'Active Workspace' : 'Workspace Sign In'}
      size="md"
      backgroundColor="#12151E"
      borderColor="#27272A"
      textColor="#F4F4F5"
      overlayBlur
      className="rounded-2xl"
    >
      {authProfile ? (
        <div className="space-y-4">
          <div className="p-3.5 rounded-lg bg-zinc-900/70 border border-zinc-800 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-zinc-400">User</span>
              <span className="text-white font-medium">{authProfile.user.name}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-zinc-400">Email</span>
              <span className="text-zinc-300 font-mono text-[11px]">{authProfile.user.email}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-zinc-400">Organization</span>
              <span className="text-emerald-400 font-medium">{authProfile.organization.name}</span>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-zinc-800">
            <Button type="button" variant="outline" size="sm" onClick={onClose}>
              Close
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                void onLogout();
                onClose();
              }}
              className="text-rose-300"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Sign Out</span>
            </Button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-2 p-1 rounded-lg bg-zinc-900 border border-zinc-800">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                onClearError();
              }}
              className={`py-1.5 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                mode === 'login' ? 'bg-zinc-800 text-white' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                onClearError();
              }}
              className={`py-1.5 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                mode === 'register'
                  ? 'bg-zinc-800 text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Create Workspace
            </button>
          </div>

          {authError && (
            <Alert variant="destructive" className="bg-rose-500/10 border-rose-500/30 text-rose-300">
              <AlertDescription className="text-xs">{authError}</AlertDescription>
            </Alert>
          )}

          {mode === 'register' && (
            <>
              <Input
                type="text"
                label="Full Name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Saswat Mohanty"
                required
              />
              <Input
                type="text"
                label="Organization / Workspace Name"
                value={orgName}
                onChange={(e) => setOrgName(e.target.value)}
                placeholder="Acme Engineering (optional)"
              />
            </>
          )}

          <Input
            type="email"
            label="Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@company.com"
            required
          />

          <Input
            type="password"
            label="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Minimum 6 characters"
            required
          />

          <div className="pt-2 flex items-center justify-end gap-2 border-t border-zinc-800">
            <Button type="button" variant="outline" size="sm" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm" disabled={isSubmitting}>
              {isSubmitting
                ? 'Please wait...'
                : mode === 'register'
                  ? 'Create Workspace'
                  : 'Sign In'}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}

