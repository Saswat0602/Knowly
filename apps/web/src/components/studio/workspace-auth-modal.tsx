'use client';

import * as React from 'react';
import { Alert, AlertDescription } from 'oryn-ui/alert';
import { Button } from 'oryn-ui/button';
import { Card } from 'oryn-ui/card';
import { Input } from 'oryn-ui/input';
import { Label } from 'oryn-ui/label';
import { Modal } from 'oryn-ui/modal';
import { PasswordInput } from 'oryn-ui/password-input';
import { Tabs, TabsList, TabsTrigger } from 'oryn-ui/tabs';
import { LogOut } from 'lucide-react';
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
          <Card className="p-3.5 rounded-lg bg-zinc-900/70 border-zinc-800 space-y-2 text-xs shadow-none">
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
          </Card>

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
          <Tabs
            value={mode}
            onValueChange={(v) => {
              setMode(v as 'login' | 'register');
              onClearError();
            }}
          >
            <TabsList className="grid w-full grid-cols-2 bg-zinc-900 border border-zinc-800">
              <TabsTrigger value="login" className="text-xs">
                Sign In
              </TabsTrigger>
              <TabsTrigger value="register" className="text-xs">
                Create Workspace
              </TabsTrigger>
            </TabsList>
          </Tabs>

          {authError && (
            <Alert variant="destructive" className="bg-rose-500/10 border-rose-500/30 text-rose-300">
              <AlertDescription className="text-xs">{authError}</AlertDescription>
            </Alert>
          )}

          {mode === 'register' && (
            <>
              <div className="space-y-1.5">
                <Label htmlFor="workspace-auth-name" className="text-xs font-medium text-zinc-300">
                  Full Name
                </Label>
                <Input
                  id="workspace-auth-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Saswat Mohanty"
                  className="bg-[#0A0C12] border-zinc-700/80 text-xs"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="workspace-auth-org" className="text-xs font-medium text-zinc-300">
                  Organization / Workspace Name
                </Label>
                <Input
                  id="workspace-auth-org"
                  type="text"
                  value={orgName}
                  onChange={(e) => setOrgName(e.target.value)}
                  placeholder="Acme Engineering (optional)"
                  className="bg-[#0A0C12] border-zinc-700/80 text-xs"
                />
              </div>
            </>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="workspace-auth-email" className="text-xs font-medium text-zinc-300">
              Email
            </Label>
            <Input
              id="workspace-auth-email"
              name="email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@company.com"
              className="bg-[#0A0C12] border-zinc-700/80 text-xs"
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="workspace-auth-password" className="text-xs font-medium text-zinc-300">
              Password
            </Label>
            <PasswordInput
              id="workspace-auth-password"
              name="password"
              autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 6 characters"
              className="bg-[#0A0C12] border-zinc-700/80 text-xs"
              required
            />
          </div>

          <div className="pt-3 flex items-center justify-end gap-2.5 border-t border-white/[0.06]">
            <Button type="button" variant="outline" size="default" className="h-9" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="default"
              size="default"
              className="h-9"
              loading={isSubmitting}
            >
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

